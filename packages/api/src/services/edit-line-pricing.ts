import type {
  AppliedProductPromotion,
  PricingBreakdown,
  PricingKind,
  PricingMode,
  ProductTaxSettings,
  TaxSettings,
} from "@louez/types";
import { resolveBilledWindow, type BilledWindowProduct } from "@louez/utils";

import {
  linePricingKind,
  NOT_RECORDED,
  pricingBasisOf,
  recordedPromotion,
  taxSettingsForRepricing,
  type TaxDisplayMode,
} from "./pricing-facts";

/**
 * The line prices of a reservation the store edits from the dashboard
 * (docs/domain/reservation-changes.md, slice 11): which product lines are
 * priced again, and from what. One function for the server
 * (`updateReservation`) and the edit form's preview, so the form shows what
 * the server writes.
 *
 * Pure: it reads no store and no catalogue.
 */

/** A line priced from its product (no price typed by hand), as it is stored before the edit. */
export interface StoredProductLine {
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  /** Its recorded tax rate; null when it recorded none. */
  taxRate: number | null;
  pricingBreakdown: PricingBreakdown | null;
}

/**
 * A stored line priced from its product, as the edit reads it, from its row
 * or from the edit form's copy of it; null for one whose price was typed by
 * hand.
 */
export function storedProductLineOf(item: {
  quantity: number;
  unitPrice: string | number;
  totalPrice: string | number;
  taxRate: string | number | null;
  pricingBreakdown: PricingBreakdown | null;
}): StoredProductLine | null {
  if (pricingBasisOf(item.pricingBreakdown)?.isManualOverride === true) return null;
  return {
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
    totalPrice: Number(item.totalPrice),
    taxRate: item.taxRate === null ? null : Number(item.taxRate),
    pricingBreakdown: item.pricingBreakdown,
  };
}

/**
 * The tax a line of an edit is priced with:
 *
 * - `recorded`: it keeps its stored price and recorded a rate: that rate,
 *   whatever the store's rates did since;
 * - `not_recorded`: it keeps its stored price and recorded no rate: it has no
 *   tax fact to keep, and is taxed by today's settings, as slice 10 prices a
 *   reservation without tax facts (the store is warned when that adds tax to
 *   it, `errors.editTaxAdded`);
 * - `today`: it is priced again (or new): today's settings, as any line.
 */
export type EditedLineTax =
  | { kind: "recorded"; rate: number }
  | { kind: "not_recorded" }
  | { kind: "today" };

export const TAX_OF_TODAY: EditedLineTax = { kind: "today" };

const toPricingMode = (value: unknown): PricingMode | null =>
  value === "hour" || value === "day" || value === "week" ? value : null;

/**
 * How a line of the edit is billed, as its window reads it
 * (`resolveBilledWindow`): as its product prices it while the product
 * exists; once it is gone, by the kind and the mode its breakdown recorded,
 * with no base period.
 */
export function editedLineBilledAs(line: {
  product:
    | { pricingKind: PricingKind; pricingMode: string | null; basePeriodMinutes?: number | null }
    | null
    | undefined;
  pricingBreakdown: PricingBreakdown | null | undefined;
}): BilledWindowProduct {
  if (line.product) {
    return {
      pricingKind: line.product.pricingKind,
      pricingMode: toPricingMode(line.product.pricingMode),
      basePeriodMinutes: line.product.basePeriodMinutes ?? null,
    };
  }
  return {
    pricingKind: linePricingKind({ pricingBreakdown: line.pricingBreakdown }),
    pricingMode: toPricingMode(line.pricingBreakdown?.pricingMode),
    basePeriodMinutes: null,
  };
}

/**
 * Whether the window a line is billed over moved in the edit: its dates
 * moved, or the pickup day went from billed to unbilled, or back, on a line
 * that bills calendar days over these dates. Turning the pickup day on or
 * off alone leaves an hourly, half-day or flat-rate line at its stored price,
 * as it leaves every line of a rental returned on its pickup day.
 */
export function editedLineWindowChanged(input: {
  datesChanged: boolean;
  pickupDayUnbilledChanged: boolean;
  start: Date;
  end: Date;
  timezone: string | null | undefined;
  /** How the line is billed (`editedLineBilledAs`). */
  billedAs: BilledWindowProduct;
}): boolean {
  if (input.datesChanged) return true;
  if (!input.pickupDayUnbilledChanged) return false;
  return (
    resolveBilledWindow({
      start: input.start,
      end: input.end,
      timezone: input.timezone,
      pickupDayUnbilled: true,
      product: input.billedAs,
    }) !== null
  );
}

/** What a line an edit leaves as stored enters the totals with. */
export interface StoredLinePrice {
  subtotal: number;
  unitPrice: number;
  tax: EditedLineTax;
  /** The promotion it recorded. */
  promotion: AppliedProductPromotion | null;
}

/** The promotion a line's breakdown recorded; null for none, or when it recorded nothing. */
export const promotionOf = (line: {
  pricingBreakdown: PricingBreakdown | null;
}): AppliedProductPromotion | null => {
  const recorded = recordedPromotion(line);
  return recorded === NOT_RECORDED ? null : recorded;
};

/**
 * A line the edit leaves exactly as stored, whatever priced it (its product,
 * a price typed by hand, a custom line): its amounts, the rate and the
 * promotion it recorded.
 */
export const storedLinePrice = (line: {
  totalPrice: string | number;
  unitPrice: string | number;
  taxRate: string | number | null;
  pricingBreakdown: PricingBreakdown | null;
}): StoredLinePrice => ({
  subtotal: Number(line.totalPrice),
  unitPrice: Number(line.unitPrice),
  tax:
    line.taxRate === null
      ? { kind: "not_recorded" }
      : { kind: "recorded", rate: Number(line.taxRate) },
  promotion: promotionOf(line),
});

export type EditedProductLinePrice =
  /** Its stored price stands: unit price, total and breakdown as they were; its tax as `tax` says. */
  | ({ kind: "kept" } & StoredLinePrice)
  /** Priced again, by the rules the edit prices a line with. */
  | { kind: "repriced" };

/**
 * A line the edit does not change keeps its price: an existing line priced
 * from its product, at the same quantity, over the same window. Whatever the
 * catalogue, its tiers, its seasons, a promotion or the tax settings did
 * since, its unit price, total and breakdown are those stored. Only a line
 * that changed, or one whose window moved (`editedLineWindowChanged`), is
 * priced again.
 *
 * `stored` is the line as stored when it was priced from its product before
 * too; null for a new line, or one whose price was typed by hand.
 */
export function priceEditedProductLine(input: {
  stored: StoredProductLine | null;
  quantity: number;
  windowChanged: boolean;
}): EditedProductLinePrice {
  const { stored } = input;
  if (stored && stored.quantity === input.quantity && !input.windowChanged) {
    return { kind: "kept", ...storedLinePrice(stored) };
  }
  return { kind: "repriced" };
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * A promotion applied as recorded on the line: its percentage taken off the
 * line's new price, as the checkout takes a promotion off
 * (`applyProductPromotion`), whether the promotion is still in force or not.
 */
export function applyRecordedPromotion(
  subtotal: number,
  promotion: Pick<AppliedProductPromotion, "percentage">,
): { subtotal: number; promotion: AppliedProductPromotion } {
  const originalSubtotal = round2(subtotal);
  const discountAmount = Math.round(originalSubtotal * promotion.percentage) / 100;
  return {
    subtotal: round2(originalSubtotal - discountAmount),
    promotion: { percentage: promotion.percentage, originalSubtotal, discountAmount },
  };
}

/**
 * The price of a line priced again from today's catalogue (`regular`, its
 * price and breakdown before any promotion), with what the line recorded at
 * booking (slice 9's facts): its promotion is applied as recorded, never
 * looked up again in today's catalogue and never dropped, so a booking made
 * during a promotion keeps it when its window or quantity changes, after the
 * promotion ended too. A recorded "none" stays recorded. A line that recorded
 * nothing (an older row) is priced without one, as before. A line the edit
 * adds is not priced here: it takes the promotion in force, as the creation
 * prices a line (`priceCartLine`).
 */
export function cataloguePriceWithRecordedPromotion(
  regular: { subtotal: number; breakdown: PricingBreakdown },
  stored: StoredProductLine | null,
): {
  subtotal: number;
  breakdown: PricingBreakdown;
  /** The promotion applied, to apply again under the locks; null for none. */
  promotion: AppliedProductPromotion | null;
} {
  const priced = subtotalWithRecordedPromotion(regular.subtotal, stored);
  if (priced.recorded === NOT_RECORDED) {
    return { subtotal: regular.subtotal, breakdown: regular.breakdown, promotion: null };
  }
  return {
    subtotal: priced.subtotal,
    breakdown: { ...regular.breakdown, promotion: priced.promotion },
    promotion: priced.promotion,
  };
}

/** The new price of a line with the promotion it recorded, and what it recorded. */
export function subtotalWithRecordedPromotion(
  subtotal: number,
  stored: StoredProductLine | null,
): {
  subtotal: number;
  promotion: AppliedProductPromotion | null;
  recorded: AppliedProductPromotion | null | typeof NOT_RECORDED;
} {
  const recorded = stored ? recordedPromotion(stored) : NOT_RECORDED;
  if (recorded === NOT_RECORDED || recorded === null) {
    return { subtotal, promotion: null, recorded };
  }
  const applied = applyRecordedPromotion(subtotal, recorded);
  return { subtotal: applied.subtotal, promotion: applied.promotion, recorded };
}

export type ProductGoneLinePrice =
  | { kind: "priced"; subtotal: number; unitPrice: number; breakdown: PricingBreakdown | null }
  /** A duration-priced line whose window moved: no price follows from what it recorded. */
  | { kind: "refused" };

/**
 * A line whose product was deleted since, which the edit changes (an
 * untouched one keeps its price, `priceEditedProductLine`). Nothing prices it
 * any more but what it stored:
 *
 * - a fixed-price line (`pricingKind: "fixed"`) whose window moved, at the
 *   same quantity: kept as stored, its unit price, total and breakdown; a
 *   fixed price does not depend on the window;
 * - its quantity changed, the window as it was, or a fixed-price line whose
 *   quantity changed: its stored total in proportion to the quantities,
 *   rounded once, its stored unit price and breakdown left as they are;
 * - a line priced by its duration whose window moved: refused, always. The
 *   store types the line's price by hand, then changes the dates.
 */
export function priceProductGoneLine(input: {
  stored: StoredProductLine | null;
  quantity: number;
  windowChanged: boolean;
}): ProductGoneLinePrice {
  const { stored } = input;
  if (!stored || stored.quantity <= 0) return { kind: "refused" };
  const fixed = stored.pricingBreakdown?.pricingKind === "fixed";
  if (input.windowChanged && !fixed) return { kind: "refused" };
  return {
    kind: "priced",
    subtotal:
      input.quantity === stored.quantity
        ? stored.totalPrice
        : round2((stored.totalPrice * input.quantity) / stored.quantity),
    unitPrice: stored.unitPrice,
    breakdown: stored.pricingBreakdown,
  };
}

/** The tax an edited reservation is totalled with (`editTaxation`). */
export interface EditTaxation {
  settings: TaxSettings | undefined;
  /** The store charges no tax any more: a line that recorded no rate has none. */
  isStoreTaxOff: boolean;
}

/**
 * The tax settings an edited reservation is totalled with: the store's as
 * they are now, in the display mode the reservation recorded. A store that
 * turned its taxes off since takes none back from a reservation booked with
 * some (M3): while a line keeps the rate it recorded, the reservation keeps
 * its own rate too, which is its delivery's.
 */
export const editTaxation = ({
  storeTax,
  recordedDisplayMode,
  recordedRate,
  lines,
}: {
  storeTax: TaxSettings | null | undefined;
  recordedDisplayMode: TaxDisplayMode | null;
  /** The store's rate the reservation was totalled with; null when it carried no tax. */
  recordedRate: number | null;
  lines: ReadonlyArray<{ tax: EditedLineTax }>;
}): EditTaxation => {
  const settings = taxSettingsForRepricing(storeTax, recordedDisplayMode);
  if (settings?.enabled || !lines.some(({ tax }) => tax.kind === "recorded")) {
    return { settings, isStoreTaxOff: false };
  }
  return {
    settings: {
      ...settings,
      enabled: true,
      defaultRate: recordedRate ?? settings?.defaultRate ?? 0,
      displayMode: recordedDisplayMode ?? settings?.displayMode ?? "inclusive",
    },
    isStoreTaxOff: true,
  };
};

/**
 * The tax settings the engine prices a line with (`EditedLineTax`): the rate
 * it recorded when it keeps its stored price and recorded one; else its
 * product's, as for any line, or none once the store charges none.
 */
export const editedLineTaxSettings = (
  tax: EditedLineTax,
  productTaxSettings: ProductTaxSettings | null | undefined,
  { isStoreTaxOff }: Pick<EditTaxation, "isStoreTaxOff">,
): ProductTaxSettings | null => {
  if (tax.kind === "recorded") return { inheritFromStore: false, customRate: tax.rate };
  return isStoreTaxOff ? { inheritFromStore: false, customRate: 0 } : (productTaxSettings ?? null);
};
