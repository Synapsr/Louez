import {
  db,
  markCreditChange,
  smsCredits,
  smsTopupTransactions,
  type Transaction,
} from "@louez/db";
import { and, eq, ne, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import { collectUnpaidSmsCredits } from "./delivery-record";

/**
 * Credits an SMS top-up its Stripe checkout paid for, once.
 *
 * Stripe may deliver the same event twice, at once: the top-up row is locked
 * and read again in the transaction, so only the delivery that finds it
 * pending adds the credits and pays the debts (`collectUnpaidSmsCredits`);
 * the others change nothing. The payment intent is credited once across
 * top-ups too.
 *
 * It takes the SMS credit rows in their lock order (lib/sms/delivery-record.ts):
 * the top-up row, then the store's credits row, then its SMS log rows.
 */
export async function creditSmsTopup(paid: {
  transactionId: string;
  storeId: string;
  checkoutSessionId: string;
  paymentIntentId: string | null;
  /** The checkout's `payment_status`: only a `paid` one is credited. */
  paymentStatus: string;
  /** The checkout's `amount_total`, in cents: the top-up's total, exactly (no tax, no discount). */
  amountTotal: number | null;
  currency: string | null;
}): Promise<{ credited: number }> {
  return db.transaction(async (tx) => {
    const [topup] = await tx
      .select({
        storeId: smsTopupTransactions.storeId,
        quantity: smsTopupTransactions.quantity,
        totalAmountCents: smsTopupTransactions.totalAmountCents,
        currency: smsTopupTransactions.currency,
        status: smsTopupTransactions.status,
        stripeSessionId: smsTopupTransactions.stripeSessionId,
      })
      .from(smsTopupTransactions)
      .where(eq(smsTopupTransactions.id, paid.transactionId))
      .for("update");
    if (!topup || topup.status !== "pending") return { credited: 0 };
    // The checkout's metadata names the top-up: it must be this store's, and this
    // session's (one written at creation; set below when the creation could not).
    if (topup.storeId !== paid.storeId) return { credited: 0 };
    if (topup.stripeSessionId && topup.stripeSessionId !== paid.checkoutSessionId) {
      return { credited: 0 };
    }
    // Paid, for what the top-up costs, in its currency.
    if (paid.paymentStatus !== "paid") return { credited: 0 };
    if (paid.amountTotal !== topup.totalAmountCents) return { credited: 0 };
    if (paid.currency?.toLowerCase() !== topup.currency.toLowerCase()) return { credited: 0 };
    if (paid.paymentIntentId) {
      const [credited] = await tx
        .select({ id: smsTopupTransactions.id })
        .from(smsTopupTransactions)
        .where(
          and(
            eq(smsTopupTransactions.stripePaymentIntentId, paid.paymentIntentId),
            ne(smsTopupTransactions.id, paid.transactionId),
          ),
        )
        .limit(1);
      if (credited) return { credited: 0 };
    }

    // What the top-up row says was bought, never what the event's metadata says.
    const quantity = topup.quantity;
    await addSmsCreditsIn(tx, topup.storeId, quantity, "purchase");
    await markCreditChange(tx, topup.storeId);

    await tx
      .update(smsTopupTransactions)
      .set({
        status: "completed",
        stripeSessionId: paid.checkoutSessionId,
        stripePaymentIntentId: paid.paymentIntentId,
        completedAt: new Date(),
      })
      .where(eq(smsTopupTransactions.id, paid.transactionId));
    return { credited: quantity };
  });
}

/** The receipt or purchase row is locked by the caller. A free addition must
 * settle any sent messages but never increase the amount bought. */
export async function addSmsCreditsIn(
  tx: Transaction,
  storeId: string,
  quantity: number,
  source: "purchase" | "grant",
) {
  const [existing] = await tx
    .select({ balance: smsCredits.balance })
    .from(smsCredits)
    .where(eq(smsCredits.storeId, storeId))
    .for("update");
  if ((existing?.balance ?? 0) + quantity > 2_147_483_647) throw new Error("SMS balance overflow");
  if (existing) {
    await tx
      .update(smsCredits)
      .set({
        balance: sql`${smsCredits.balance} + ${quantity}`,
        totalPurchased:
          source === "purchase" ? sql`${smsCredits.totalPurchased} + ${quantity}` : undefined,
        updatedAt: new Date(),
      })
      .where(eq(smsCredits.storeId, storeId));
  } else {
    await tx.insert(smsCredits).values({
      id: nanoid(),
      storeId,
      balance: quantity,
      totalPurchased: source === "purchase" ? quantity : 0,
    });
  }
  await collectUnpaidSmsCredits(tx, storeId);
}
