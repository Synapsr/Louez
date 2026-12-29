import "server-only";

import { and, eq } from "drizzle-orm";

import { db, payments, reservations } from "@louez/db";

/**
 * The session a return names by its payment, when the store's own processor opened it: a
 * processor does not write its page's id in the address it sends the customer back to, so
 * Louez writes its own. Only a payment of this reservation, in this store.
 */
export async function checkoutSessionOfPayment(
  storeId: string,
  reservationId: string,
  paymentId: string | null,
): Promise<string | null> {
  if (!paymentId) return null;
  const [row] = await db
    .select({ sessionId: payments.checkoutSessionId })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .where(
      and(
        eq(payments.id, paymentId),
        eq(payments.reservationId, reservationId),
        eq(reservations.storeId, storeId),
      ),
    );
  return row?.sessionId ?? null;
}
