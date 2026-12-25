import { useMemo } from "react";
import { useStoreDurationRounding } from "@/contexts/store-context";

import {
  editedLineBilledAs,
  editedLineTaxSettings,
  editedLineWindowChanged,
  editTaxation,
  priceEditedProductLine,
  priceProductGoneLine,
  promotionOf,
  storedLinePrice,
  subtotalWithRecordedPromotion,
  TAX_OF_TODAY,
  type EditedLineTax,
} from "@louez/api/services/edit-line-pricing";
import { priceCatalogLine } from "@louez/api/services/catalogue-line-pricing";
import type { TaxDisplayMode } from "@louez/api/services/pricing-facts";
import { computeReservationTotals } from "@louez/api/services/reservation-totals";
import type {
  AppliedProductPromotion,
  DurationRoundingMode,
  PricingKind,
  PricingMode,
  TaxSettings,
} from "@louez/types";
import {
  billedPeriodCount,
  billedWindowDuration,
  billedWindowMinutes,
  calculateDurationMinutes,
  isRateBasedProduct,
  minutesToPriceDuration,
  roundToMinorUnit,
  getRentalOverpaid,
  getRentalRemaining,
} from "@louez/utils";

import { calculateCartItemPrice } from "@/lib/utils/cart-pricing";
import { calculateDuration } from "@/lib/utils/duration";
import { getEffectiveDiscountPercent } from "@/lib/utils/util.discount-visibility";

import type {
  CalculatedEditableItem,
  EditableItem,
  ReservationCalculations,
  ReservationItem,
  TierDiscount,
} from "../types";
import { isAddedLine } from "../utils/editable-items";

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateUnitPriceFromTotal(params: {
  totalPrice: number;
  quantity: number;
  duration: number;
  pricingKind: PricingKind;
}): number {
  const effectiveDuration = params.pricingKind === "fixed" ? 1 : params.duration;
  return effectiveDuration > 0 && params.quantity > 0
    ? params.totalPrice / (effectiveDuration * params.quantity)
    : params.totalPrice;
}

/**
 * The pricing discount the line gets, for its label (`-20%`, or `-20% (7+ days)`
 * for a tier-based product, in the dashboard's language). A rate-based product
 * says the percentage saved; a tier-based one the tier that applied, when the
 * discount is that tier's. A season priced the line with its own tiers: the
 * product's thresholds are not the ones applied, the percentage reads alone.
 */
function appliedTierDiscount(
  item: EditableItem,
  discountPercent: number | null,
  duration: number,
  seasonApplied: boolean,
): TierDiscount | null {
  if (!discountPercent || discountPercent <= 0) return null;

  const percentOnly = { percent: Math.round(discountPercent), threshold: null };
  if (seasonApplied || isRateBasedProduct({ basePeriodMinutes: item.basePeriodMinutes })) {
    return percentOnly;
  }

  // The highest tier this duration reaches.
  const applicableTier = [...(item.product?.pricingTiers ?? [])]
    .sort((a, b) => b.minDuration - a.minDuration)
    .find((tier) => duration >= tier.minDuration);

  if (!applicableTier || Math.round(applicableTier.discountPercent) !== percentOnly.percent) {
    return percentOnly;
  }

  return {
    ...percentOnly,
    threshold: { minDuration: applicableTier.minDuration, pricingMode: item.pricingMode },
  };
}

/**
 * Whether the window a line is billed over moved in the edit, as the server
 * decides it (`editedLineWindowChanged`): the dates moved, or the pickup day
 * turned on or off on a line billed by calendar days. A line priced from its
 * product that did not move keeps its stored price.
 */
export function editableItemWindowChanged(
  item: Pick<EditableItem, "product" | "stored">,
  edit: {
    datesChanged: boolean;
    pickupDayUnbilledChanged: boolean;
    start: Date;
    end: Date;
    timezone: string | undefined;
  },
): boolean {
  return editedLineWindowChanged({
    ...edit,
    billedAs: editedLineBilledAs({
      product: item.product,
      pricingBreakdown: item.stored?.pricingBreakdown,
    }),
  });
}

/**
 * Calculate the price for a single editable item, as the server prices it
 * (slice 11, `@louez/api/services/edit-line-pricing`): a line priced from its
 * product that the edit does not change keeps its stored price; priced again,
 * it goes through `calculateCartItemPrice` (seasonal, rate-based, tier-based
 * and fixed pricing), with the promotion it recorded; a line whose product
 * is gone follows what it recorded. A line the edit adds is priced as the
 * server prices it (`priceCatalogLine`, on the product as the server's
 * catalogue holds it), with the promotion in force at `pricedAt`, the
 * server's instant. Manual-price items use the user-set unit price
 * directly, per period billed. `windowChanged`: the window the line is
 * billed over is not the one stored (`editedLineWindowChanged`).
 */
export function calculateEditableItemPrice(
  item: EditableItem,
  startDate: Date,
  endDate: Date,
  timezone?: string,
  windowChanged = false,
  /** The reservation's currency: a typed price's total rounded once in its minor unit, as the server rounds it. */
  currency?: string,
  /** The server's instant: a line the edit adds takes the promotion in force at it. */
  pricedAt?: Date,
  /** The reservation does not bill its pickup day: an eligible line is priced over its billed days. */
  pickupDayUnbilled = false,
  /** The store's rounding of durations (`StoreSettings.durationRounding`), as the server prices with it. */
  durationRounding?: DurationRoundingMode,
): {
  totalPrice: number;
  effectiveUnitPrice: number;
  displayPricingMode: PricingMode;
  tierDiscount: TierDiscount | null;
  discount: number;
  originalSubtotal: number;
  savings: number;
  discountPercent: number | null;
  duration: number;
  displayDuration: number;
  tax: EditedLineTax;
  /** The promotion in its price, as the server records it. */
  promotion: AppliedProductPromotion | null;
} {
  const resolvePricingModeFromMinutes = (
    periodMinutes: number | null | undefined,
    fallback: PricingMode,
  ): PricingMode => {
    if (!periodMinutes || periodMinutes <= 0) {
      return fallback;
    }

    const period = minutesToPriceDuration(periodMinutes);
    if (period.unit === "week") return "week";
    if (period.unit === "day") return "day";
    return "hour";
  };

  const resolveRateDisplayPricingMode = (
    targetMinutes: number,
    fallback: PricingMode,
  ): PricingMode => {
    const periods = [
      item.product?.basePeriodMinutes ?? null,
      ...(item.product?.pricingTiers ?? []).map((tier) => tier.period ?? null),
    ]
      .filter((period): period is number => typeof period === "number" && period > 0)
      .sort((a, b) => a - b);

    if (periods.length === 0) {
      return fallback;
    }

    const applicablePeriod =
      [...periods].reverse().find((period) => period <= targetMinutes) ?? periods[0];

    return resolvePricingModeFromMinutes(applicablePeriod, fallback);
  };

  const mode = item.pricingMode;
  const duration = billedPeriodCount({
    start: startDate,
    end: endDate,
    timezone,
    pickupDayUnbilled,
    pricingKind: item.pricingKind,
    pricingMode: mode,
    basePeriodMinutes: item.basePeriodMinutes,
  });

  // A line priced from its product, kept at its stored price, or its product gone.
  if (!item.isManualPrice && item.productId) {
    const kept = priceEditedProductLine({
      stored: item.stored,
      quantity: item.quantity,
      windowChanged,
    });
    const gone =
      kept.kind === "kept" || item.product
        ? null
        : priceProductGoneLine({
            stored: item.stored,
            quantity: item.quantity,
            windowChanged,
          });
    if (kept.kind === "kept" || gone) {
      // A line the server refuses (its product gone, priced by its duration, its window moved) is written nothing.
      const totalPrice =
        kept.kind === "kept"
          ? kept.subtotal
          : gone?.kind === "priced"
            ? gone.subtotal
            : (item.stored?.totalPrice ?? 0);
      return {
        totalPrice,
        effectiveUnitPrice:
          duration > 0 && item.quantity > 0 ? totalPrice / duration / item.quantity : totalPrice,
        displayPricingMode: item.pricingMode,
        tierDiscount: null,
        discount: 0,
        originalSubtotal: totalPrice,
        savings: 0,
        discountPercent: null,
        duration,
        displayDuration: duration,
        tax: kept.kind === "kept" ? kept.tax : TAX_OF_TODAY,
        promotion: item.stored && promotionOf(item.stored),
      };
    }
  }

  // Manual price or custom item (no product): simple multiplication
  if (item.isManualPrice || !item.product) {
    const totalPrice = roundToMinorUnit(item.unitPrice * duration * item.quantity, currency);
    return {
      totalPrice,
      effectiveUnitPrice: item.unitPrice,
      displayPricingMode: item.pricingMode,
      tierDiscount: null,
      discount: 0,
      originalSubtotal: totalPrice,
      savings: 0,
      discountPercent: null,
      duration,
      displayDuration: duration,
      tax: TAX_OF_TODAY,
      promotion: null,
    };
  }

  const product = item.product;
  const startIso = startDate.toISOString();
  const endIso = endDate.toISOString();
  // A line the edit adds: the server's price, the promotion in force at the server's instant.
  const added =
    isAddedLine(item) && pricedAt
      ? priceCatalogLine(
          {
            ...product.catalogue,
            ...(timezone ? { timezone } : {}),
            ...(durationRounding ? { durationRounding } : {}),
          },
          {
            productId: product.id,
            quantity: item.quantity,
            startDate: startIso,
            endDate: endIso,
            pickupDayUnbilled,
          },
          pricedAt,
        )
      : null;

  // Delegate to the shared pricing utility — same logic as the storefront
  const result = calculateCartItemPrice(
    {
      timezone,
      promotionTimezone: product.catalogue.promotionTimezone,
      // What the line shows of a promotion: only a line the edit adds takes today's.
      promotion: added ? product.catalogue.promotion : null,
      price: parseFloat(product.price),
      deposit: parseFloat(product.deposit),
      quantity: item.quantity,
      startDate: startIso,
      endDate: endIso,
      pricingMode: mode,
      pricingKind: product.pricingKind,
      productPricingMode: (product.pricingMode as PricingMode) ?? mode,
      basePeriodMinutes: product.basePeriodMinutes ?? null,
      enforceStrictTiers: product.enforceStrictTiers ?? false,
      pricingTiers: product.pricingTiers.map((t) => ({
        id: t.id,
        minDuration: t.minDuration,
        discountPercent: t.discountPercent,
        period: t.period ?? null,
        price: t.price ?? null,
      })),
      seasonalPricings: product.seasonalPricings,
      durationRounding,
      pickupDayUnbilled,
    },
    null,
    null,
    pricedAt,
  );
  const durationMinutes = result.billedWindow
    ? billedWindowMinutes(result.billedWindow)
    : calculateDurationMinutes(startDate, endDate);

  // Added: the server's price. Priced again: the promotion the line recorded, applied as recorded.
  const { subtotal, promotion } =
    added ?? subtotalWithRecordedPromotion(result.subtotal, item.stored);
  const tierDiscount = appliedTierDiscount(
    item,
    result.discountPercent,
    duration,
    (result.seasonalSegments ?? []).some((segment) => segment.seasonalPricingId !== null),
  );

  const displayPricingMode = isRateBasedProduct({
    basePeriodMinutes: product.basePeriodMinutes,
  })
    ? resolveRateDisplayPricingMode(durationMinutes, mode)
    : mode;
  const displayDuration =
    product.pricingKind === "fixed"
      ? 1
      : result.billedWindow
        ? billedWindowDuration(result.billedWindow, displayPricingMode)
        : calculateDuration(startDate, endDate, displayPricingMode);

  // Derive an effective unit price for display (total / duration / quantity)
  const effectiveUnitPrice =
    displayDuration > 0 && item.quantity > 0
      ? subtotal / displayDuration / item.quantity
      : parseFloat(product.price);

  return {
    totalPrice: subtotal,
    effectiveUnitPrice,
    displayPricingMode,
    tierDiscount,
    discount: result.discountPercent ?? 0,
    originalSubtotal: result.originalSubtotal,
    // Ordinary duration rates are cheaper than repeated base periods; that gap
    // is not a promotion, so only explicit discounts count as savings.
    savings: getEffectiveDiscountPercent(result) > 0 ? result.savings : 0,
    discountPercent: result.discountPercent,
    duration,
    displayDuration,
    tax: TAX_OF_TODAY,
    promotion: promotion ?? null,
  };
}

/** A line as the preview's totals count it. */
export type PreviewedLine = Pick<
  CalculatedEditableItem,
  "totalPrice" | "effectiveUnitPrice" | "product"
> &
  Partial<Pick<CalculatedEditableItem, "tax" | "promotion">>;

/**
 * The stored lines of an edit that changes nothing that prices them (its
 * delivery fee alone, `changeReservationDeliveryFee`): each keeps its amount,
 * its promotion and the rate it recorded, a price typed by hand included.
 */
export const storedPreviewLines = (items: readonly ReservationItem[]): PreviewedLine[] =>
  items.map((item) => {
    const { subtotal, unitPrice, tax, promotion } = storedLinePrice(item);
    return {
      totalPrice: subtotal,
      effectiveUnitPrice: unitPrice,
      product: item.product,
      tax,
      promotion,
    };
  });

/** What the edit form's summary shows of the totals the edit will write. */
export interface EditPreviewTotals {
  /** The lines plus the insurance, as the reservation stores its subtotal. */
  subtotal: number;
  /** The tax, or null with taxes off. */
  taxAmount: number | null;
  /** The total tax included: what the edit writes, and the form sends. */
  total: number;
  /** Prices given before tax: the subtotal and the tax are shown as lines of their own. */
  taxOnTop: boolean;
}

/**
 * The totals the edit will write (slice 10): the tax engine over the lines,
 * the insurance (exempt), the delivery fee and the discount, in the mode the
 * reservation recorded or else the store's, with the same function and the
 * same inputs as the server (`priceReservationEdit`). One call gives the
 * total and the figures the summary shows beside it.
 */
export function previewEditTotals(params: {
  items: readonly PreviewedLine[];
  insuranceAmount: number;
  discountAmount: number;
  /** The discount is a promo code's: a promoted line takes no share of it. */
  isPromoCodeDiscount: boolean;
  deliveryFee: number;
  deposit: number;
  storeTax: TaxSettings | undefined;
  recordedTaxDisplayMode: TaxDisplayMode | null;
  /** The store's rate the reservation recorded, null when it carried no tax. */
  recordedTaxRate: number | null;
  /** The reservation's currency, as the server totals it. */
  currency?: string;
}): EditPreviewTotals {
  const lines = params.items.map((item) => ({ ...item, tax: item.tax ?? TAX_OF_TODAY }));
  const taxation = editTaxation({
    storeTax: params.storeTax,
    recordedDisplayMode: params.recordedTaxDisplayMode,
    recordedRate: params.recordedTaxRate,
    lines,
  });
  const totals = computeReservationTotals({
    lines: lines.map((line) => ({
      subtotal: roundCurrency(line.totalPrice),
      unitPrice: roundCurrency(line.effectiveUnitPrice),
      taxSettings: editedLineTaxSettings(line.tax, line.product?.taxSettings, taxation),
      promotion: params.isPromoCodeDiscount ? line.promotion : null,
    })),
    insuranceAmount: params.insuranceAmount,
    discountAmount: params.discountAmount,
    deliveryFee: params.deliveryFee,
    totalDeposit: params.deposit,
    taxSettings: taxation.settings,
    currency: params.currency,
  });
  return {
    subtotal: totals.subtotal,
    taxAmount: totals.taxAmount,
    total: totals.total,
    taxOnTop: totals.taxEnabled && totals.displayMode === "exclusive",
  };
}

/** The edit summary's figures, each one stored now or about to be written. */
export interface EditSummaryFigures {
  /** The total as stored, tax included. */
  before: number;
  /** The total the edit writes, tax included. */
  after: number;
  /** `after` less `before`, in the currency's minor unit. */
  difference: number;
  /** The discount stored, which `after` takes off; zero for none. */
  discount: number;
  /** With prices before tax: the subtotal and the tax of `after`; else null. */
  taxLines: { subtotal: number; tax: number } | null;
  /** Prices are entered before tax: the summary's « Sous-total » says « HT », as in production. */
  subtotalExclTax: boolean;
  /**
   * What `after` leaves between the store and the customer, from what settles the
   * rental now (`getRentalPaid`): `refund`, what was paid beyond it; `due`, what is
   * still to pay; null when it is paid exactly.
   */
  balance: { kind: "refund" | "due"; amount: number } | null;
}

const balanceAfter = (
  after: number,
  rentalPaid: number,
  currency: string,
): EditSummaryFigures["balance"] => {
  const overpaid = getRentalOverpaid({ totalAmount: after }, rentalPaid);
  if (overpaid > 0) return { kind: "refund", amount: overpaid };
  const due = getRentalRemaining({ totalAmount: after }, rentalPaid, currency);
  return due > 0 ? { kind: "due", amount: due } : null;
};

export const editSummaryFigures = (input: {
  storedTotal: number;
  preview: EditPreviewTotals;
  discountAmount: number;
  /** What settles the rental now (`getRentalPaid`), in the reservation's currency. */
  rentalPaid: number;
  currency: string;
}): EditSummaryFigures => ({
  before: input.storedTotal,
  after: input.preview.total,
  difference: roundToMinorUnit(input.preview.total - input.storedTotal, input.currency),
  discount: input.discountAmount > 0 ? input.discountAmount : 0,
  taxLines: input.preview.taxOnTop
    ? { subtotal: input.preview.subtotal, tax: input.preview.taxAmount ?? 0 }
    : null,
  subtotalExclTax: input.preview.taxOnTop,
  balance: balanceAfter(input.preview.total, input.rentalPaid, input.currency),
});

interface UseEditReservationPricingParams {
  startDate: Date | undefined;
  endDate: Date | undefined;
  items: EditableItem[];
  /** The window as stored: a line is priced again when the window is not this one. */
  storedWindow?: { start: Date; end: Date; pickupDayUnbilled: boolean };
  /** Whether the edit leaves the pickup day unbilled. */
  pickupDayUnbilled: boolean;
  /**
   * The time zone the window's days are counted in: the reservation's
   * `pricingTimezone`, the store's once the dates change.
   */
  timezone: string;
  /** The reservation's currency, in whose minor unit a typed price's total is rounded. */
  currency?: string;
  /** The server's instant when it read the reservation (`EditReservationFormProps.pricedAt`). */
  pricedAt: Date;
}

export function useEditReservationPricing({
  startDate,
  endDate,
  items,
  storedWindow,
  pickupDayUnbilled,
  timezone,
  currency,
  pricedAt,
}: UseEditReservationPricingParams) {
  const durationRounding = useStoreDurationRounding();
  // The periods a price typed per period counts: the billed days when the pickup day is not.
  const getDurationForMode = (mode: PricingMode) => {
    if (!startDate || !endDate) return 0;
    return billedPeriodCount({
      start: startDate,
      end: endDate,
      timezone,
      pickupDayUnbilled,
      pricingKind: "duration",
      pricingMode: mode,
    });
  };

  const newDuration = startDate && endDate ? calculateDuration(startDate, endDate, "day") : 0;
  const storedStart = storedWindow?.start.getTime();
  const storedEnd = storedWindow?.end.getTime();
  const storedPickupDayUnbilled = storedWindow?.pickupDayUnbilled;

  const calculations = useMemo<ReservationCalculations>(() => {
    if (!startDate || !endDate) {
      return {
        items: items.map((item) => ({
          ...item,
          totalPrice: 0,
          duration: 0,
          displayDuration: 0,
          effectiveUnitPrice: item.unitPrice,
          displayPricingMode: item.pricingMode,
          tierDiscount: null,
          discount: 0,
          originalSubtotal: 0,
          savings: 0,
          discountPercent: null,
          tax: TAX_OF_TODAY,
          promotion: null,
        })),
        linesSubtotal: 0,
        deposit: 0,
        totalSavings: 0,
      };
    }

    const datesChanged =
      storedStart === undefined ||
      startDate.getTime() !== storedStart ||
      endDate.getTime() !== storedEnd;
    const pickupDayUnbilledChanged = pickupDayUnbilled !== storedPickupDayUnbilled;
    const calculatedItems: CalculatedEditableItem[] = [];
    let linesSubtotal = 0;
    let deposit = 0;
    let totalSavings = 0;

    for (const item of items) {
      const windowChanged = editableItemWindowChanged(item, {
        datesChanged,
        pickupDayUnbilledChanged,
        start: startDate,
        end: endDate,
        timezone,
      });
      const priceResult = calculateEditableItemPrice(
        item,
        startDate,
        endDate,
        timezone,
        windowChanged,
        currency,
        pricedAt,
        pickupDayUnbilled,
        durationRounding,
      );

      calculatedItems.push({
        ...item,
        totalPrice: priceResult.totalPrice,
        duration: priceResult.duration,
        displayDuration: priceResult.displayDuration,
        effectiveUnitPrice: priceResult.effectiveUnitPrice,
        displayPricingMode: priceResult.displayPricingMode,
        tierDiscount: priceResult.tierDiscount,
        discount: priceResult.discount,
        originalSubtotal: priceResult.originalSubtotal,
        savings: priceResult.savings,
        discountPercent: priceResult.discountPercent,
        tax: priceResult.tax,
        promotion: priceResult.promotion,
      });

      linesSubtotal = roundCurrency(linesSubtotal + priceResult.totalPrice);
      deposit = roundCurrency(deposit + item.depositPerUnit * item.quantity);
      totalSavings = roundCurrency(totalSavings + priceResult.savings);
    }

    return {
      items: calculatedItems,
      linesSubtotal,
      deposit,
      totalSavings,
    };
  }, [
    items,
    startDate,
    endDate,
    timezone,
    storedStart,
    storedEnd,
    storedPickupDayUnbilled,
    pickupDayUnbilled,
    currency,
    pricedAt,
    durationRounding,
  ]);

  return {
    getDurationForMode,
    newDuration,
    calculations,
  };
}
