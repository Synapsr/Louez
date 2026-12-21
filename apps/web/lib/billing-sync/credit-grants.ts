import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import {
  aiCredits,
  db,
  isCreditSyncEnabled,
  markStore,
  excludeDemoStores,
  storeCreditGrants,
  stores,
} from "@louez/db";
import { addAiCreditsIn } from "@/lib/ai/advisor/credits";
import { addSmsCreditsIn } from "@/lib/sms/topup-credits";
import type { BillingLog } from "./alerts";

const maximum = 2_147_483_647;
const quantity = z.int().min(0).max(maximum);
const grant = z
  .object({
    id: z.uuidv4().regex(/^[0-9a-f-]+$/),
    storeId: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
    version: z.int().min(1).max(4_294_967_295),
    sms: quantity,
    ai: quantity,
  })
  .refine(({ sms, ai }) => sms > 0 || ai > 0);

export const creditGrants = z
  .array(grant)
  .max(100)
  .refine(
    (items) =>
      new Set(items.map((item) => item.storeId)).size === items.length &&
      new Set(items.map((item) => item.id)).size === items.length,
  );
type Grant = z.infer<typeof grant>;

/** Serialize first receipt, retries and account deletion on the exact store.
 * The receipt and both additions commit together, before the next relay. */
async function applyGrant(instruction: Grant) {
  const { id, storeId, version, sms, ai } = instruction;
  await db.transaction(async (tx) => {
    const [store] = await tx
      .select({ id: stores.id })
      .from(stores)
      .where(and(eq(stores.id, storeId), excludeDemoStores()))
      .for("update");
    if (store?.id !== storeId) return;
    const [last] = await tx
      .select({ version: storeCreditGrants.version })
      .from(storeCreditGrants)
      .where(eq(storeCreditGrants.storeId, storeId))
      .orderBy(desc(storeCreditGrants.version))
      .limit(1)
      .for("update");
    if ((last?.version ?? 0) + 1 !== version) return;
    await tx.insert(storeCreditGrants).values({ ...instruction, createdAt: new Date() });
    if (sms) await addSmsCreditsIn(tx, storeId, sms, "grant");
    if (ai) {
      const added = await addAiCreditsIn(tx, {
        storeId,
        credits: ai,
        type: "grant",
        dedupKey: `credit:${id}`,
      });
      if (!added) throw new Error("Conflicting credit receipt");
      const [row] = await tx
        .select({
          balance: aiCredits.balanceMicro,
          granted: aiCredits.totalGrantedMicro,
        })
        .from(aiCredits)
        .where(eq(aiCredits.storeId, storeId));
      if (!row || !Number.isSafeInteger(row.balance) || !Number.isSafeInteger(row.granted))
        throw new Error("AI balance overflow");
    }
    await markStore(tx, storeId);
  });
}

/** An unavailable store must not prevent the rest of the signed batch. */
export async function applyCreditGrants(items: Grant[], log: BillingLog) {
  if (!isCreditSyncEnabled()) return;
  for (const item of items) {
    try {
      await applyGrant(item);
    } catch {
      log.error("billing", "Could not apply a credit instruction. It will be retried.");
    }
  }
}
