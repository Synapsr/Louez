import type {
  AppliedProductPromotion,
  PricingBreakdown,
  PricingKind,
  TaxSettings,
} from "@louez/types";

/**
 * The facts a reservation was priced with (docs/domain/reservation-changes.md,
 * slice 9; M3): the tax display mode on the reservation, the exemption and the
 * promotion on each line. A fact that was not recorded reads as
 * `"not_recorded"`, never as zero, false or none: rows written before
 * migration 0107 hold none, nor does a line's promotion where its creator
 * did not price it with the checkout's engine (a price typed by hand, a
 * custom line, a line the dashboard's edit added before it applied the
 * promotion in force).
 *
 * Pure, with no runtime import.
 */
export const NOT_RECORDED = "not_recorded" as const;
export type Recorded<T> = T | typeof NOT_RECORDED;

export type TaxDisplayMode = "inclusive" | "exclusive";

/**
 * The display mode the tax engine prices with for these settings: the store's
 * when taxes are on, else `inclusive` (prices are the totals), as
 * `computeReservationTotals` reads them. What a creator records.
 */
export const taxDisplayModeOf = (settings: TaxSettings | undefined | null): TaxDisplayMode =>
  settings?.enabled ? settings.displayMode : "inclusive";

/**
 * The tax settings a reservation is priced again with: whether taxes are on
 * and the store's rate, as today; the display mode it recorded, when it did,
 * so a price keeps the meaning it was entered with (slice 10).
 */
export const taxSettingsForRepricing = (
  settings: TaxSettings | undefined | null,
  recorded: TaxDisplayMode | null,
): TaxSettings | undefined =>
  settings?.enabled && recorded ? { ...settings, displayMode: recorded } : (settings ?? undefined);

/**
 * Whether the discount a reservation stores is a promo code's. A code never
 * applies to a promoted line, which takes no share of it; a discount the
 * store typed is off the whole order, its promoted lines included.
 */
export const isPromoCodeDiscount = (reservation: {
  promoCodeId: string | null;
  promoCodeSnapshot: unknown;
}): boolean => reservation.promoCodeId !== null || reservation.promoCodeSnapshot !== null;

/**
 * The breakdown the dashboard's edit reads a line's pricing basis from (its
 * mode, its kind, a price typed by hand): none for a breakdown written only
 * to record facts, as a line had none before those were recorded. So
 * recording a fact never changes what a later edit computes.
 */
export const pricingBasisOf = (
  breakdown: PricingBreakdown | null | undefined,
): PricingBreakdown | null => (breakdown && !breakdown.factsOnly ? breakdown : null);

const toPricingKind = (value: unknown): PricingKind | null =>
  value === "fixed" || value === "duration" ? value : null;

/**
 * Whether a line's price is one fixed amount or an amount per period: its
 * product says it while it exists; once the product is gone, the kind the
 * line's breakdown recorded, whatever else that breakdown is for (a
 * breakdown written only to record facts included: the kind is one of them).
 * A line that recorded none is priced per period, as before. So a price
 * typed on a fixed-price line whose product was deleted stays one amount,
 * not an amount a day.
 */
export const linePricingKind = (line: {
  product?: { pricingKind?: unknown } | null;
  pricingBreakdown?: PricingBreakdown | null;
}): PricingKind =>
  toPricingKind(line.product?.pricingKind) ??
  toPricingKind(line.pricingBreakdown?.pricingKind) ??
  "duration";

/** How the reservation's prices were entered, tax included or not. */
export const recordedTaxDisplayMode = (reservation: {
  taxDisplayMode: TaxDisplayMode | null;
}): Recorded<TaxDisplayMode> => reservation.taxDisplayMode ?? NOT_RECORDED;

/** Whether the line is outside the tax by rule (insurance). */
export const recordedTaxExempt = (item: { taxExempt: boolean | null }): Recorded<boolean> =>
  item.taxExempt ?? NOT_RECORDED;

/**
 * The promotion the line's price applied: the promotion, or `null` when none
 * did. A breakdown without the `promotion` key, or no breakdown, did not
 * record it.
 */
export const recordedPromotion = (item: {
  pricingBreakdown: PricingBreakdown | null;
}): Recorded<AppliedProductPromotion | null> =>
  item.pricingBreakdown && "promotion" in item.pricingBreakdown
    ? (item.pricingBreakdown.promotion ?? null)
    : NOT_RECORDED;
