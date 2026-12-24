import { and, eq, isNotNull, isNull } from "drizzle-orm";

import { readContractTermsHash } from "@louez/api/services/contract-terms";
import { reservations, type Transaction } from "@louez/db";

/**
 * A seeded signature covers its reservation's terms as seeded, as a customer
 * signing them records: without it, the contract reads as changed since
 * signing. Run once the store's reservations and their lines are written.
 */
export async function recordSeededSignedTerms(
  db: Pick<Transaction, "select" | "update">,
  storeId: string,
): Promise<void> {
  const signed = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(
      and(
        eq(reservations.storeId, storeId),
        isNotNull(reservations.signedAt),
        isNull(reservations.signedTermsHash),
      ),
    );
  for (const { id } of signed) {
    await db
      .update(reservations)
      .set({ signedTermsHash: await readContractTermsHash(id, db) })
      .where(eq(reservations.id, id));
  }
}
