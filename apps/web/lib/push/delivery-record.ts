import "server-only";

import { db, pushDeliveries } from "@louez/db";
import { eq } from "drizzle-orm";

/** The two ways a store notification reaches a member's device. */
export type PushProvider = "browser" | "native";

/**
 * The providers an outbox row (its id) already reached: a retry of the row
 * sends only to the others, so a phone or a browser that got the push never
 * gets it twice. The record goes with the row when the outbox prunes it.
 */
export async function deliveredPushProviders(effectId: string): Promise<Set<PushProvider>> {
  const rows = await db
    .select({ provider: pushDeliveries.provider })
    .from(pushDeliveries)
    .where(eq(pushDeliveries.effectId, effectId));
  return new Set(rows.map((row) => row.provider));
}

/** Records that the row's push reached `provider`. Recording it twice changes nothing. */
export async function recordPushDelivery(effectId: string, provider: PushProvider): Promise<void> {
  await db.insert(pushDeliveries).ignore().values({ effectId, provider });
}
