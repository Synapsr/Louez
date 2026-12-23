/**
 * What a reservation's payments are invoiced for. A late fee kept from the
 * capture of a card hold is money of that capture: one of the two invoices
 * bills it, never both. The late fee's own does, with its own line and tax,
 * and the capture is invoiced for the rest; a capture already invoiced whole
 * leaves the late fee kept from it since without an invoice.
 */

/** The payments that are the store's revenue, each invoiced once received. */
export const REVENUE_PAYMENT_TYPES = [
  "rental",
  "damage",
  "adjustment",
  "deposit_capture",
  "late_fee",
] as const;

export interface RevenuePaymentRow {
  readonly id: string;
  readonly type: string;
  readonly status: string;
  /** As stored (`decimal(10,2)`). */
  readonly amount: string;
  readonly stripeRefundId: string | null;
  readonly refundOfPaymentId: string | null;
  readonly retainedFromPaymentId: string | null;
}

const hundredths = (amount: string) => Math.round(Number(amount) * 100);

const isRevenue = (payment: RevenuePaymentRow) =>
  payment.status === "completed" &&
  payment.stripeRefundId === null &&
  payment.refundOfPaymentId === null &&
  (REVENUE_PAYMENT_TYPES as readonly string[]).includes(payment.type) &&
  hundredths(payment.amount) > 0;

/** The late fees kept from a payment, in hundredths. */
const keptFrom = (payment: RevenuePaymentRow, rows: readonly RevenuePaymentRow[]) =>
  rows
    .filter((row) => row.retainedFromPaymentId === payment.id && isRevenue(row))
    .reduce((sum, row) => sum + hundredths(row.amount), 0);

/**
 * The amount `payment`'s invoice bills, in hundredths; 0 when it has nothing
 * to bill. `rows`, the payments of its reservation; `invoiced`, what the
 * invoice of each payment that has one bills, in hundredths.
 */
export function amountToInvoice(
  payment: RevenuePaymentRow,
  rows: readonly RevenuePaymentRow[],
  invoiced: ReadonlyMap<string, number>,
): number {
  if (!isRevenue(payment) || invoiced.has(payment.id)) return 0;
  const amount = hundredths(payment.amount);
  if (payment.type === "deposit_capture") return Math.max(0, amount - keptFrom(payment, rows));

  const source = rows.find((row) => row.id === payment.retainedFromPaymentId);
  const onSource = source && invoiced.get(source.id);
  if (source?.type !== "deposit_capture" || onSource === undefined) return amount;
  const onSiblings = rows
    .filter((row) => row.retainedFromPaymentId === source.id)
    .reduce((sum, row) => sum + (invoiced.get(row.id) ?? 0), 0);
  return onSource + onSiblings + amount > hundredths(source.amount) ? 0 : amount;
}
