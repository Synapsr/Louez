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
 * The breakdown is shown only when it adds up to what was stored. It may not:
 * the discount stored is the one asked, which the engine caps at what it can
 * apply to; lines priced in fractions of a minor unit are rounded one by one;
 * a message queued before it carried the delivery fee and the discount has
 * neither. Then the totals stand alone: total before tax, tax and total, or
 * the total and the tax it includes.
 *
 * The deposit is never part of the total: it comes last, apart.
 */

import { isReservationDelivered, type ReservationLegFields } from "@louez/utils";

/** How the reservation's prices read: no tax, tax included, or tax added on top. */
export type ReservationTotalsMode = "untaxed" | "inclusive" | "exclusive";

export type ReservationTotalsRowKind =
  /** The lines and the insurance, as priced (before tax in `exclusive` mode). */
  | "itemsSubtotal"
  /** Negative: the discount subtracted. */
  | "discount"
  /** 0 when the delivery is free: shown as such, never as an amount. */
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
  /** A leg goes to an address: free, the delivery still has its row, at 0. */
  isDelivered?: boolean;
  depositAmount?: number | null;
  subtotalExclTax?: number | null;
  taxAmount?: number | null;
  /** The reservation's tax rate, named by the tax rows when the amounts bear it out. */
  taxRate?: number | null;
  /** Null on a reservation older than the recorded mode: then read from its amounts. */
  taxDisplayMode?: "inclusive" | "exclusive" | null;
}

export interface ReservationTotalsLayout {
  mode: ReservationTotalsMode;
  rows: ReservationTotalsRow[];
  /**
   * The rate the tax rows name: the reservation's, when its amounts bear it
   * out; null when they do not (a product's own rate, a line outside the
   * tax), so no label states a rate the amounts contradict.
   */
  taxRate: number | null;
}

/** Half a cent: how far a sum may be from the amount it explains and still add up. */
const ROUNDING_TOLERANCE = 0.005;
/** How far the tax may be from the rate applied to the part before tax: the lines' rounding. */
const TAX_RATE_TOLERANCE = 0.02;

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
export interface StoredReservationTotals extends ReservationLegFields {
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
  isDelivered: isReservationDelivered(stored),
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
  const showsDelivery = deliveryFee > 0 || amounts.isDelivered === true;
  const adjustedSubtotal = amounts.subtotalAmount - discount + deliveryFee;
  const mode = resolveMode(amounts, totalExclTax, adjustedSubtotal);
  // What the items, the discount and the delivery fee must come to.
  const base = mode === "exclusive" ? totalExclTax : amounts.totalAmount;
  const addsUp = Math.abs(adjustedSubtotal - base) < ROUNDING_TOLERANCE;
  const showsBreakdown = addsUp && (isAdjusted || showsDelivery || mode !== "untaxed");

  const rows: ReservationTotalsRow[] = [];
  if (showsBreakdown) {
    rows.push({ kind: "itemsSubtotal", amount: amounts.subtotalAmount });
    if (discount > 0) rows.push({ kind: "discount", amount: -discount });
    if (showsDelivery) rows.push({ kind: "deliveryFee", amount: deliveryFee });
  }

  if (mode === "exclusive") {
    // The items alone already say the total before tax; otherwise it has a row.
    if (!showsBreakdown || isAdjusted) rows.push({ kind: "totalExclTax", amount: totalExclTax });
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

  const rate = positive(amounts.taxRate);
  const rateHolds =
    mode !== "untaxed" &&
    rate > 0 &&
    totalExclTax > 0 &&
    Math.abs((totalExclTax * rate) / 100 - tax) <= TAX_RATE_TOLERANCE;
  return { mode, rows, taxRate: rateHolds ? rate : null };
};

/** A delivery that costs nothing: its row says so in a word, not "0.00". */
export const isFreeDeliveryRow = (row: ReservationTotalsRow): boolean =>
  row.kind === "deliveryFee" && row.amount === 0;

/** The tax rate as a label shows it: "20", "5,5" in French, never "20.00". */
export const formatTaxRate = (rate: number | null | undefined, locale: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(rate ?? 0);
