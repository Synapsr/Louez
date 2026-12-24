import { isOnlinePaymentMethod } from "./util.payment-method";

/**
 * How a `payments` row moves money. `packages/db/src/payment-receipts.ts`
 * applies the same rule in SQL: change one, change the other.
 */

export interface StripeRefundIds {
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  checkoutSessionId?: string | null;
}

/**
 * A Stripe refund is its own positive row: it carries the refund id and none of
 * the ids a charge is created with. The refund id alone is not enough, since
 * older webhooks also stamped it on the refunded charge. Both charge ids must be
 * loaded and empty: a caller that did not select them never loses a receipt.
 */
export const isStripeRefundRow = (payment: StripeRefundIds): boolean =>
  Boolean(payment.stripeRefundId) &&
  payment.stripePaymentIntentId === null &&
  payment.checkoutSessionId === null;

/**
 * Money received: never a row that gives money back, whether a refund linked to
 * the payment it gives back or a Stripe refund. A refund still pending at Stripe
 * is `pending` too: whoever reads "a payment on its way" (a Checkout Session
 * waiting, 3DS) reads receipts only. `isPaymentReceiptSql` in
 * `packages/db/src/payment-receipts.ts` applies the same rule in SQL.
 */
export const isPaymentReceipt = (
  row: StripeRefundIds & { refundOfPaymentId?: string | null },
): boolean => !row.refundOfPaymentId && !isStripeRefundRow(row);

/**
 * A refund Louez asked of the store's own processor: a row linked to the payment it gives
 * back, whose method is that processor's.
 */
const isProcessorRefundRow = (row: RefundCountRow): boolean =>
  Boolean(row.refundOfPaymentId) && row.method === "online";

type RefundCountRow = StripeRefundIds & {
  status: string;
  refundOfPaymentId?: string | null;
  method?: string;
};

/**
 * Whether a refund row counts the money it gives back, as the totals and Stripe
 * count it: `completed`, or a Stripe refund Stripe still states pending, which
 * Stripe already counts on its charge (the charge row is netted by it), or one
 * asked of the store's own processor and not refused, so it is never asked twice. A
 * pending row is a refund on its way all the same: the archive waits for it.
 * `packages/db/src/payment-receipts.ts` (`refundRowCountsSql`) applies the same
 * rule in SQL: change one, change the other.
 */
export const refundRowCounts = (row: RefundCountRow): boolean =>
  row.status === "completed" ||
  (row.status === "pending" && (isStripeRefundRow(row) || isProcessorRefundRow(row)));

/** A payment row as `getSettledPaymentAmount` reads it. */
export interface SettledPaymentRow extends StripeRefundIds {
  id?: string;
  type: string;
  status: string;
  amount: string | number;
  /** Set on the row that gives money back for another row. */
  refundOfPaymentId?: string | null;
  /** With `currency`, tells a Stripe payment, whose currency is its own. */
  method?: string;
  currency?: string | null;
}

/**
 * Whether a payment row is money in `currency`, the reservation's. Only a Stripe
 * payment states its own currency: any other row is in its reservation's, whatever
 * the column holds (older manual rows kept its EUR default). `sales-analytics.ts`
 * applies the same rule in SQL. A row loaded without its method or its currency
 * counts: a caller that did not select them never loses a receipt.
 */
export const isPaymentInCurrency = (
  payment: Pick<SettledPaymentRow, "method" | "currency">,
  currency: string,
): boolean =>
  !isOnlinePaymentMethod(payment.method) ||
  !payment.currency ||
  payment.currency.toUpperCase() === currency.toUpperCase();

const toAmount = (value: string | number): number => {
  const amount = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(amount) ? amount : 0;
};

/**
 * Completed money of one type, refunds of that type subtracted (`refundRowCounts`). A
 * refund is a row pointing at the row it gives back (`refundOfPaymentId`), so its own
 * `type` is not what it refunds. A Stripe refund row counts for nothing: the
 * webhook already brought the charge it refunds down to its net amount.
 *
 * With `currency`, the reservation's, a payment in another currency counts for
 * nothing: it does not reduce what the reservation is owed. Neither does a refund
 * of such a payment, nor of a payment that is not completed: it gives back
 * money that was never counted.
 */
export const getSettledPaymentAmount = (
  payments: readonly SettledPaymentRow[],
  type: string,
  currency?: string,
): number => {
  const byId = new Map(payments.flatMap((payment) => (payment.id ? [[payment.id, payment]] : [])));
  return payments.reduce((sum, payment) => {
    if (isStripeRefundRow(payment)) return sum;
    if (payment.refundOfPaymentId ? !refundRowCounts(payment) : payment.status !== "completed") {
      return sum;
    }
    const amount = toAmount(payment.amount);
    if (payment.refundOfPaymentId) {
      const original = byId.get(payment.refundOfPaymentId);
      if (original?.type !== type || original.status !== "completed") return sum;
      return currency && !isPaymentInCurrency(original, currency) ? sum : sum - amount;
    }
    if (currency && !isPaymentInCurrency(payment, currency)) return sum;
    return payment.type === type ? sum + amount : sum;
  }, 0);
};

/**
 * The payments that settle a rental: the completed rental payments in the
 * reservation's currency, net of the completed refunds linked to them, never
 * below zero. The one definition every reader of a rental's balance uses (the
 * reservation's page and payment section, the list, the payment recorded by
 * hand, the payment request, the extension). `getUpcomingRevenue` in
 * `packages/api/src/services/sales-analytics.ts` holds the same rule in SQL:
 * change one, change the other.
 */
export const getRentalPaid = (payments: readonly SettledPaymentRow[], currency: string): number =>
  Math.max(0, getSettledPaymentAmount(payments, "rental", currency));
