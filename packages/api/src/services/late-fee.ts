import type { LateFeeRule, PricingBreakdown, StoreSettings } from "@louez/types";
import {
  getEffectiveTaxRate,
  isReservationCatchUp,
  minorUnitsPerUnit,
  roundToMinorUnit,
  shareOut,
  startedDaysBetween,
  taxSettingsToConfig,
} from "@louez/utils";

import { priceAddedTime, type AddedTimeRental } from "./added-time-pricing";
import type { PricingCatalog } from "./catalogue-line-pricing";
import { currencyFit, fromHundredths, hundredthsOf, type CurrencyFit } from "./payment-amount";
import { shareLateFeeByRate } from "./late-fee-rates";
import { linePricingKind, taxSettingsForRepricing, type TaxDisplayMode } from "./pricing-facts";
import { computeReservationTotals, getItemTaxLineId, type TaxedLine } from "./reservation-totals";

/**
 * What a late return costs, from the rule its reservation kept
 * (`reservations.late_fee_rule`). Pure: `late-fee-records.ts` reads what these
 * functions take and writes what they give.
 *
 * - The time charged runs from the due date to the return, less the grace
 *   period: a return within it costs nothing, a later one is not charged for it.
 * - With the rental's own prices, the late lines cost together what an
 *   extension to that time would have added (`priceAddedTime`): one that reaches
 *   a cheaper tier takes off what the others add, as in the extension's total,
 *   and never below nothing. A line an extension cannot price (typed by hand,
 *   discounted, its product or its prices changed since) counts for its agreed
 *   price in proportion to the time. A flat rate counts for nothing.
 * - With an amount per day, the whole reservation costs it once per day
 *   started on the store's clock, less what its earlier returns counted.
 * - The cap holds for the reservation, all its returns together.
 *
 * Amounts include tax and are rounded to the reservation's currency.
 */

/** The largest amount a fee's column holds, in hundredths. */
const MAX_HUNDREDTHS = 9_999_999_999;

/** A line of the reservation, part or all of which comes back late. */
export interface LateFeeLine {
  id: string;
  productId: string | null;
  /** What the line rents, and how many of them come back with this return. */
  quantity: number;
  returning: number;
  totalPrice: string;
  taxRate: string | null;
  taxAmount: string | null;
  totalExclTax: string | null;
  taxExempt: boolean | null;
  pricingBreakdown: PricingBreakdown | null;
}

/** A fee an earlier return of the reservation left, not undone. */
export interface CountedLateFee {
  computedAmount: string;
  amount: string;
}

export interface LateFeeInput {
  rule: LateFeeRule;
  rental: AddedTimeRental & {
    taxDisplayMode: TaxDisplayMode | null;
    subtotalAmount: string;
    discountAmount: string | null;
  };
  /** The reservation's currency. */
  currency: string;
  /** The store's taxes, and the time zone the rental was priced in. */
  settings: Pick<StoreSettings, "timezone" | "tax"> | null;
  /** What comes back with this return and can be late: never a consumable. */
  lines: readonly LateFeeLine[];
  /** The products still sold, for the rental's own prices. */
  catalog: PricingCatalog;
  returnedAt: Date;
  counted: readonly CountedLateFee[];
}

/** A row to write: a late line, or the whole return with an amount per day. */
export interface LateFeeRow {
  reservationItemId: string | null;
  quantity: number | null;
  taxRate: string | null;
  computedAmount: string;
}

export interface LateFeeQuote {
  dueAt: Date;
  returnedAt: Date;
  /** Something comes back past the grace period: a fee can be charged. */
  late: boolean;
  /** Whole minutes since the due date, the grace period included. */
  lateMinutes: number;
  /** What the rule gives for this return. */
  computedAmount: string;
  rows: LateFeeRow[];
  /** The most this return may be charged under the cap; null without one. */
  maxAmount: string | null;
  /**
   * The return is recorded long after the due date (`isReservationCatchUp`):
   * the gear most likely came back and nobody closed the reservation. The fee
   * is proposed, and charged only when the store asks for it.
   */
  suggestedOnly: boolean;
}

const sumOf = (values: readonly string[]) =>
  values.reduce((total, value) => total + hundredthsOf(value), 0);

const toHundredths = (amount: number, currency: string) =>
  Math.round(roundToMinorUnit(amount, currency) * 100);

/** `total`, in hundredths, shared out by `weights` in whole minor units of `currency` (`shareOut`). */
function shareOutIn(total: number, weights: readonly number[], currency: string): number[] {
  const unit = 100 / minorUnitsPerUnit(currency);
  return shareOut(Math.round(total / unit), weights).map((units) => units * unit);
}

/** The tax rate a line's fee is charged at: the one it recorded, else today's. */
function taxRateOf(line: LateFeeLine, input: LateFeeInput): number | null {
  if (line.taxExempt) return null;
  if (line.taxRate !== null) return Number(line.taxRate);
  const product = line.productId ? input.catalog.get(line.productId) : undefined;
  return getEffectiveTaxRate(
    taxSettingsToConfig(input.settings?.tax ?? undefined),
    product?.taxSettings,
  );
}

/** Each line's price for the added time as an extension charges it, tax included; null where it cannot. */
function extensionPrices(input: LateFeeInput, end: Date): Map<string, number> {
  const { rental, catalog, currency } = input;
  const prices = new Map<string, number>();
  // Before tax in a store that charges none any more, or with a discount to
  // share out again: an extension is priced by hand.
  if (rental.taxDisplayMode === "exclusive" && !input.settings?.tax?.enabled) return prices;
  if (Number(rental.discountAmount ?? 0) > 0) return prices;
  const lines = input.lines.flatMap((line) =>
    line.productId &&
    catalog.has(line.productId) &&
    line.pricingBreakdown?.isManualOverride !== true
      ? [{ ...line, productId: line.productId, extended: line.returning }]
      : [],
  );
  const priced = priceAddedTime({ catalog, rental, lines, end });
  if (!priced) return prices;

  const taxed = (cart: ReadonlyArray<Pick<TaxedLine, "subtotal" | "unitPrice" | "taxSettings">>) =>
    computeReservationTotals({
      lines: cart.map((line, index) => {
        const recorded = lines[index]?.taxRate ?? null;
        return {
          subtotal: line.subtotal,
          unitPrice: line.unitPrice,
          taxSettings:
            recorded === null
              ? line.taxSettings
              : { inheritFromStore: false, customRate: Number(recorded) },
        };
      }),
      insuranceAmount: 0,
      discountAmount: 0,
      deliveryFee: 0,
      totalDeposit: 0,
      taxSettings: taxSettingsForRepricing(input.settings?.tax, rental.taxDisplayMode),
      currency,
    }).taxByLineId;
  const before = taxed(priced.original.lines);
  const after = taxed(priced.lines);
  for (const [index, line] of lines.entries()) {
    const booked = priced.original.lines[index];
    const taxLine = getItemTaxLineId(index);
    if (!booked || Math.round(booked.subtotal * 100) !== hundredthsOf(line.totalPrice)) continue;
    prices.set(
      line.id,
      (after.get(taxLine)?.amountInclTax ?? 0) - (before.get(taxLine)?.amountInclTax ?? 0),
    );
  }
  return prices;
}

/** A line's agreed price in proportion to the added time, tax included and its discount taken off. */
function agreedPriceFor(line: LateFeeLine, input: LateFeeInput, end: Date): number {
  const { rental } = input;
  const booked = rental.endDate.getTime() - rental.startDate.getTime();
  if (booked <= 0 || line.quantity <= 0) return 0;
  const subtotal = Number(rental.subtotalAmount);
  const discount = Number(rental.discountAmount ?? 0);
  // What a taxed line recorded is net of its share of the discount already.
  const agreed =
    line.totalExclTax !== null && line.taxAmount !== null
      ? Number(line.totalExclTax) + Number(line.taxAmount)
      : Number(line.totalPrice) * (subtotal > 0 ? Math.max(0, 1 - discount / subtotal) : 1);
  const added = end.getTime() - rental.endDate.getTime();
  return ((agreed * line.returning) / line.quantity) * (added / booked);
}

/**
 * What the late lines cost at the rental's own prices: the supplement of the
 * whole return, shared over the lines whose price goes up by what each adds.
 */
function rentalRateRows(input: LateFeeInput, end: Date): LateFeeRow[] {
  const { currency } = input;
  const extension = extensionPrices(input, end);
  // Signed: a longer duration can reach a cheaper tier and bring a line's price down.
  const added = input.lines.map((line) => {
    const fixed =
      linePricingKind({
        product: line.productId ? input.catalog.get(line.productId) : null,
        pricingBreakdown: line.pricingBreakdown,
      }) === "fixed";
    return fixed
      ? 0
      : toHundredths(extension.get(line.id) ?? agreedPriceFor(line, input, end), currency);
  });
  const supplement = Math.max(
    0,
    added.reduce((sum, amount) => sum + amount, 0),
  );
  const shares = shareOutIn(
    supplement,
    added.map((amount) => Math.max(0, amount)),
    currency,
  );
  return input.lines.map((line, index) => ({
    reservationItemId: line.id,
    quantity: line.returning,
    taxRate: taxRateOf(line, input)?.toFixed(2) ?? null,
    computedAmount: fromHundredths(shares[index] ?? 0),
  }));
}

/** One row for the return: the days started since the due date, less those its earlier returns counted. */
function dailyRows(input: LateFeeInput, end: Date): LateFeeRow[] {
  const days = startedDaysBetween(input.rental.endDate, end, input.settings?.timezone);
  const owed = hundredthsOf(input.rule.amount ?? "0") * days;
  const counted = sumOf(input.counted.map((fee) => fee.computedAmount));
  const tax = taxSettingsToConfig(input.settings?.tax ?? undefined);
  return [
    {
      reservationItemId: null,
      quantity: null,
      taxRate: tax?.rate.toFixed(2) ?? null,
      computedAmount: fromHundredths(Math.max(0, owed - counted)),
    },
  ];
}

/** What a return costs, as its rule says it. */
export function quoteLateFee(input: LateFeeInput): LateFeeQuote {
  const { rule, rental, returnedAt, counted, currency } = input;
  const dueAt = rental.endDate;
  const end = new Date(returnedAt.getTime() - rule.graceMinutes * 60_000);
  const lateMinutes = Math.max(0, Math.floor((returnedAt.getTime() - dueAt.getTime()) / 60_000));
  const base = { dueAt, returnedAt, lateMinutes, suggestedOnly: false };
  if (end <= dueAt || input.lines.length === 0) {
    return { ...base, late: false, computedAmount: "0.00", rows: [], maxAmount: null };
  }

  const rows = rule.method === "fixed_per_day" ? dailyRows(input, end) : rentalRateRows(input, end);
  const cap = rule.cap === null ? null : hundredthsOf(rule.cap);
  const owed = sumOf(counted.map((fee) => fee.amount));
  // A fee the store cancelled stays counted: a later return never charges it again.
  const computedBefore = sumOf(counted.map((fee) => fee.computedAmount));
  const amounts = rows.map((row) => hundredthsOf(row.computedAmount));
  const total = Math.min(
    amounts.reduce((sum, amount) => sum + amount, 0),
    cap === null ? MAX_HUNDREDTHS : Math.max(0, cap - Math.max(owed, computedBefore)),
    MAX_HUNDREDTHS,
  );
  const shares = shareOutIn(total, amounts, currency);
  return {
    ...base,
    late: true,
    computedAmount: fromHundredths(total),
    rows: rows.map((row, index) => ({
      ...row,
      computedAmount: fromHundredths(shares[index] ?? 0),
    })),
    maxAmount: cap === null ? null : fromHundredths(Math.max(0, cap - owed)),
    suggestedOnly: isReservationCatchUp(dueAt, returnedAt),
  };
}

/** What the store asks of a fee: an amount of its own, or nothing with why. Absent: the rule's. */
export type LateFeeRequest = { amount: string } | { waive: true; reason: string };

/** What becomes of a return's fee. */
export type LateFeeOutcome =
  /** Nothing to charge: back in time, or the rule gives nothing. */
  | "none"
  | "applied"
  /** Cancelled by the store. */
  | "waived"
  /** Proposed, not charged (`suggestedOnly`). */
  | "suggested";

export type LateFeeRefusal =
  | { code: "not_late" }
  /** Nothing charged of a fee the rule gives: it is cancelled, with why, or not at all. */
  | { code: "reason_required"; computed: string }
  | { code: Exclude<CurrencyFit, "fits"> }
  | { code: "above_cap"; maxAmount: string };

export type LateFeeDecision =
  | {
      ok: true;
      outcome: LateFeeOutcome;
      /** What is owed for this return. */
      amount: string;
      reason: string | null;
      rows: Array<LateFeeRow & { amount: string }>;
    }
  | { ok: false; refusal: LateFeeRefusal };

/** Whether an amount typed for a fee fits the currency and what the cap leaves. */
export function lateFeeAmountRefusal(
  amount: string,
  currency: string,
  maxAmount: string | null,
): LateFeeRefusal | null {
  const fit = currencyFit(amount, currency);
  if (fit !== "fits") return { code: fit };
  return maxAmount !== null && hundredthsOf(amount) > hundredthsOf(maxAmount)
    ? { code: "above_cap", maxAmount }
    : null;
}

/**
 * `amount` shared out over rows by what the rule gave each, no tax rate under
 * what its invoices already bill (`shareLateFeeByRate`).
 */
export const shareLateFee = (
  amount: string,
  rows: ReadonlyArray<{ computedAmount: string; taxRate: string | null }>,
  currency: string,
  billed: ReadonlyMap<string, number> = new Map(),
): string[] =>
  shareLateFeeByRate(
    hundredthsOf(amount),
    rows.map((row) => ({ taxRate: row.taxRate, computed: hundredthsOf(row.computedAmount) })),
    billed,
    100 / minorUnitsPerUnit(currency),
  ).map(fromHundredths);

/** What a return charges, from its quote and what the store asked. */
export function decideLateFee(
  quote: LateFeeQuote,
  request: LateFeeRequest | undefined,
  currency: string,
): LateFeeDecision {
  const decided = (outcome: LateFeeOutcome, amount: string, reason: string | null = null) => {
    const shares = shareLateFee(amount, quote.rows, currency);
    return {
      ok: true as const,
      outcome,
      amount,
      reason,
      rows:
        outcome === "none"
          ? []
          : quote.rows.flatMap((row, index) => {
              const share = shares[index] ?? "0.00";
              const empty = hundredthsOf(row.computedAmount) === 0 && hundredthsOf(share) === 0;
              return empty ? [] : [{ ...row, amount: share }];
            }),
    };
  };
  const nothing = hundredthsOf(quote.computedAmount) === 0;

  if (!request) {
    if (nothing) return decided("none", "0.00");
    return quote.suggestedOnly
      ? decided("suggested", "0.00")
      : decided("applied", quote.computedAmount);
  }
  if ("waive" in request) {
    if (!quote.late) return { ok: false, refusal: { code: "not_late" } };
    return nothing ? decided("none", "0.00") : decided("waived", "0.00", request.reason);
  }
  const amount = fromHundredths(hundredthsOf(request.amount));
  // Zero says no fee was seen: true, or the caller is told of the one there is now.
  if (hundredthsOf(amount) === 0) {
    return nothing
      ? decided("none", amount)
      : { ok: false, refusal: { code: "reason_required", computed: quote.computedAmount } };
  }
  if (!quote.late) return { ok: false, refusal: { code: "not_late" } };
  const refusal = lateFeeAmountRefusal(request.amount, currency, quote.maxAmount);
  return refusal ? { ok: false, refusal } : decided("applied", amount);
}
