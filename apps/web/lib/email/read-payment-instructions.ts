import { and, eq } from "drizzle-orm";

import { db, reservations } from "@louez/db";

import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import {
  getPaymentInstructionsView,
  type PaymentInstructionsView,
} from "@/lib/reservations/util.payment-instructions";

/**
 * The store's payment instructions for a reservation's e-mail, read as it goes out: what is
 * left to pay then. Null when nothing is, or when the store wrote none.
 */
export async function readPaymentInstructions(
  storeId: string,
  reservationId: string,
): Promise<PaymentInstructionsView | null> {
  const row = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)),
    columns: { status: true, totalAmount: true, currency: true },
    with: {
      payments: true,
      store: {
        columns: {
          settings: true,
          stripeAccountId: true,
          stripeChargesEnabled: true,
          paymentProcessor: true,
          demoVertical: true,
        },
      },
    },
  });
  if (!row) return null;
  return getPaymentInstructionsView({
    store: row.store,
    reservation: row,
    currency: reservationCurrency(row.currency, row.store.settings),
  });
}
