import { keptAfterRefunds } from "@/lib/reservations/util.kept-late-fees";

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

/** A payment as the credit notes of a refund read it, in hundredths. */
interface InvoicedPayment {
  readonly paymentId: string;
  /** What its invoice bills, 0 without one, and what its credit notes gave back. */
  readonly invoiced: number;
  readonly credited: number;
}

/** What a refund credits on one payment's invoice, in hundredths. */
export interface RefundCredit {
  readonly paymentId: string;
  readonly amount: number;
}

/**
 * How a refund of a payment that late fees are kept from is credited: that
 * payment's invoice and each fee's own bill a part of the same money, and the
 * refund gives back the first before the others (`keptAfterRefunds`). Each
 * credit brings its invoice down to what is kept of it now, all of them
 * together never above the refund.
 */
export function refundCredits(input: {
  /** This refund, and all the completed ones of the payment, it included. */
  readonly refund: number;
  readonly refunded: number;
  readonly payment: InvoicedPayment & { readonly gross: number };
  /** The late fees kept from it, oldest first, with what each took. */
  readonly lateFees: ReadonlyArray<InvoicedPayment & { readonly gross: number }>;
}): RefundCredit[] {
  const { payment, lateFees } = input;
  const net = Math.max(0, payment.gross - input.refunded);
  const still = keptAfterRefunds(
    net,
    lateFees.map((fee) => fee.gross),
  );
  const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
  // A payment invoiced whole before a late fee was kept from it bills that fee too.
  const own = payment.gross - sum(lateFees.map((fee) => fee.gross));
  const feesOnItsInvoice = Math.min(
    Math.max(0, payment.invoiced - own),
    sum(still.filter((_, index) => lateFees[index]?.invoiced === 0)),
  );
  const owed = [
    { ...payment, kept: net - sum(still) + feesOnItsInvoice },
    ...lateFees.map((fee, index) => ({ ...fee, kept: still[index] ?? 0 })).reverse(),
  ];
  let left = input.refund;
  return owed.flatMap(({ paymentId, invoiced, credited, kept }) => {
    const amount = Math.min(left, Math.max(0, invoiced - credited - kept));
    left -= amount;
    return amount > 0 ? [{ paymentId, amount }] : [];
  });
}
