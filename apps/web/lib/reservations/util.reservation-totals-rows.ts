/**
 * The totals of a reservation as rows whose every line adds up from top to
 * bottom: one order for the e-mails, the contract, the dashboard and the
 * customer's account.
 *
 * What the reservation stores (`computeReservationTotals`): `subtotalAmount`
 * is the lines and the insurance, before the discount and the delivery fee;
 * `subtotalExclTax` and `taxAmount` split the whole total, discount and
 * delivery fee included, so `subtotalExclTax + taxAmount = totalAmount`.
 * Printed above the delivery fee, that split reads as if the fee came on top
 * of a total that already holds it.
 *
 * - Prices with tax, or no tax: items − discount + delivery fee = total, then
 *   the tax the total includes, as "of which" rows.
 * - Prices before tax: items − discount + delivery fee = total before tax,
 *   + tax = total.
 *
 * The deposit is never part of the total: it comes last, apart.
 */

/** How the reservation's prices read: no tax, tax included, or tax added on top. */
export type ReservationTotalsMode = "untaxed" | "inclusive" | "exclusive";

export type ReservationTotalsRowKind =
  /** The lines and the insurance, as priced (before tax in `exclusive` mode). */
  | "itemsSubtotal"
  /** Negative: the discount subtracted. */
  | "discount"
  | "deliveryFee"
  /** `exclusive` mode: the sum before tax, once a discount or a fee changed it. */
  | "totalExclTax"
  /** `exclusive` mode: the tax added on top. */
  | "tax"
  /** What the customer pays for the rental, tax included. */
  | "total"
  /** `inclusive` mode: the part of the total before tax. */
  | "includedExclTax"
  /** `inclusive` mode: the tax the total includes. */
  | "includedTax"
  /** Held apart, never in the total. */
  | "deposit";

export interface ReservationTotalsRow {
  kind: ReservationTotalsRowKind;
  /** Signed as the row adds up: a discount is negative. */
  amount: number;
}

export interface ReservationTotalsAmounts {
  subtotalAmount: number;
  totalAmount: number;
  discountAmount?: number | null;
  deliveryFee?: number | null;
  depositAmount?: number | null;
  subtotalExclTax?: number | null;
  taxAmount?: number | null;
  /** The tax rate, for the tax rows' labels; the rows themselves do not need it. */
  taxRate?: number | null;
  /** Null on a reservation older than the recorded mode: then read from its amounts. */
  taxDisplayMode?: "inclusive" | "exclusive" | null;
}

export interface ReservationTotalsLayout {
  mode: ReservationTotalsMode;
  rows: ReservationTotalsRow[];
}

const positive = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

const parseAmount = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * The amounts as a reservation row stores them (`decimal` columns read as
 * strings); the total may come already read, as the rental amount.
 */
export interface StoredReservationTotals {
  subtotalAmount: string;
  totalAmount: string | number;
  discountAmount?: string | null;
  deliveryFee?: string | null;
  depositAmount?: string | null;
  subtotalExclTax?: string | null;
  taxAmount?: string | null;
  taxRate?: string | null;
  taxDisplayMode?: "inclusive" | "exclusive" | null;
}

export const toReservationTotalsAmounts = (
  stored: StoredReservationTotals,
): ReservationTotalsAmounts => ({
  subtotalAmount: parseAmount(stored.subtotalAmount) ?? 0,
  totalAmount: parseAmount(stored.totalAmount) ?? 0,
  discountAmount: parseAmount(stored.discountAmount),
  deliveryFee: parseAmount(stored.deliveryFee),
  depositAmount: parseAmount(stored.depositAmount),
  subtotalExclTax: parseAmount(stored.subtotalExclTax),
  taxAmount: parseAmount(stored.taxAmount),
  taxRate: parseAmount(stored.taxRate),
  taxDisplayMode: stored.taxDisplayMode ?? null,
});

const resolveMode = (
  amounts: ReservationTotalsAmounts,
  totalExclTax: number,
  adjustedSubtotal: number,
): ReservationTotalsMode => {
  if (positive(amounts.taxAmount) === 0) return "untaxed";
  if (amounts.taxDisplayMode) return amounts.taxDisplayMode;
  // Not recorded: the lines were priced before tax when, less the discount
  // and plus the delivery fee, they come to the total before tax.
  return Math.abs(adjustedSubtotal - totalExclTax) <
    Math.abs(adjustedSubtotal - amounts.totalAmount)
    ? "exclusive"
    : "inclusive";
};

export const getReservationTotalsRows = (
  amounts: ReservationTotalsAmounts,
): ReservationTotalsLayout => {
  const discount = positive(amounts.discountAmount);
  const deliveryFee = positive(amounts.deliveryFee);
  const deposit = positive(amounts.depositAmount);
  const tax = positive(amounts.taxAmount);
  const totalExclTax = amounts.subtotalExclTax ?? amounts.totalAmount - tax;
  const isAdjusted = discount > 0 || deliveryFee > 0;
  const mode = resolveMode(amounts, totalExclTax, amounts.subtotalAmount - discount + deliveryFee);

  const rows: ReservationTotalsRow[] = [];
  if (isAdjusted || mode !== "untaxed") {
    rows.push({ kind: "itemsSubtotal", amount: amounts.subtotalAmount });
  }
  if (discount > 0) rows.push({ kind: "discount", amount: -discount });
  if (deliveryFee > 0) rows.push({ kind: "deliveryFee", amount: deliveryFee });

  if (mode === "exclusive") {
    if (isAdjusted) rows.push({ kind: "totalExclTax", amount: totalExclTax });
    rows.push({ kind: "tax", amount: tax });
    rows.push({ kind: "total", amount: amounts.totalAmount });
  } else {
    rows.push({ kind: "total", amount: amounts.totalAmount });
    if (mode === "inclusive") {
      rows.push({ kind: "includedExclTax", amount: totalExclTax });
      rows.push({ kind: "includedTax", amount: tax });
    }
  }

  if (deposit > 0) rows.push({ kind: "deposit", amount: deposit });
  return { mode, rows };
};

/** The tax rate as a label shows it: "20", "5,5" in French, never "20.00". */
export const formatTaxRate = (rate: number | null | undefined, locale: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(rate ?? 0);
