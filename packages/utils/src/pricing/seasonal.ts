import type { PricingKind, PricingMode, Rate } from "@louez/types";

import type {
  SeasonalPricingConfig,
  PricingSegment,
  SeasonalPriceResult,
  ProductPricing,
  RateBasedPricing,
} from "./types";
import {
  calculateRentalPrice,
  calculateFixedPrice,
  calculateRateBasedPrice,
  calculateDuration,
  calculateDurationMinutes,
  isRateBasedProduct,
  isFixedPriceProduct,
} from "./calculate";
import { billedWindowDuration, billedWindowMinutes, type BilledWindow } from "./billed-window";
import { storeDayKey, storeDayOf, storeDayStart, storeTimezone } from "./store-days";

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Find the seasonal pricing that applies for a given date.
 * Returns null if the date falls in the base pricing period.
 */
export function findSeasonalPricingForDate(
  seasonalPricings: SeasonalPricingConfig[],
  dateStr: string, // YYYY-MM-DD
): SeasonalPricingConfig | null {
  for (const sp of seasonalPricings) {
    if (dateStr >= sp.startDate && dateStr <= sp.endDate) {
      return sp;
    }
  }
  return null;
}

/** The store's calendar date of an instant, `YYYY-MM-DD`. */
const toDateKey = (d: Date, timezone: string): string => storeDayKey(storeDayOf(d, timezone));

interface RawSegment {
  /** The start, store time, of the segment's first day. */
  firstDay: Date;
  /** The start, store time, of the day after its last day. */
  endDay: Date;
  /** Calendar days from its first day through its last. */
  days: number;
  seasonalPricing: SeasonalPricingConfig | null;
}

/**
 * Build contiguous segments from a reservation date range, grouping
 * consecutive calendar days, in the store's time zone (UTC without one),
 * that share the same pricing.
 */
export function buildRawSegments(
  seasonalPricings: SeasonalPricingConfig[],
  startDate: Date,
  endDate: Date,
  timezone?: string,
): RawSegment[] {
  const zone = storeTimezone(timezone);
  const segments: RawSegment[] = [];

  // Walk the calendar days by their dates, so a day of 23 or 25 hours, or one
  // whose midnight daylight saving skips, is still exactly one day.
  let day = storeDayOf(startDate, zone);
  let dayStart = storeDayStart(day, zone);

  while (dayStart < endDate) {
    const nextDayStart = storeDayStart(day + 1, zone);
    const sp = findSeasonalPricingForDate(seasonalPricings, storeDayKey(day));
    const spId = sp?.id ?? null;

    const lastSegment = segments[segments.length - 1];
    const lastSpId = lastSegment?.seasonalPricing?.id ?? null;

    if (lastSegment && lastSpId === spId) {
      // Extend current segment
      lastSegment.endDay = nextDayStart;
      lastSegment.days += 1;
    } else {
      // Start a new segment
      segments.push({
        firstDay: dayStart,
        endDay: nextDayStart,
        days: 1,
        seasonalPricing: sp,
      });
    }

    day += 1;
    dayStart = nextDayStart;
  }

  return segments;
}

/**
 * Calculate a seasonal-aware rental price.
 *
 * If the product has no seasonal pricing, this delegates directly to the
 * existing calculation functions (zero overhead).
 *
 * When seasonal pricing exists and overlaps with the reservation dates,
 * the reservation is split into contiguous segments by pricing period.
 * Each seasonal grid is evaluated for the full rental duration, then weighted
 * by its share of the elapsed time. Minimums and duration tiers never restart
 * at a season boundary; the product billing mode remains in effect. Days and
 * seasons are read in `product.timezone`, UTC for a store without one, so a
 * server and a browser in other zones price the same days.
 *
 * With a `billedWindow` (the pickup day not billed, `resolveBilledWindow`),
 * the rental is priced over that window's calendar days instead of its
 * physical period: each day counts 24 hours, a day of daylight saving time
 * included, and each season its share of the days.
 */
export function calculateSeasonalAwarePrice(
  product: {
    timezone?: string;
    basePrice: number;
    basePeriodMinutes: number | null;
    deposit: number;
    pricingKind?: PricingKind;
    pricingMode: PricingMode;
    enforceStrictTiers: boolean;
    durationRounding?: "exact" | "ceil_day";
    tiers: Array<{
      id?: string;
      minDuration: number | null;
      discountPercent: number | null;
      displayOrder?: number;
    }>;
    rates: Rate[];
  },
  seasonalPricings: SeasonalPricingConfig[],
  startDate: Date | string,
  endDate: Date | string,
  quantity: number,
  billedWindow?: BilledWindow | null,
): SeasonalPriceResult {
  const physicalStart = typeof startDate === "string" ? new Date(startDate) : startDate;
  const physicalEnd = typeof endDate === "string" ? new Date(endDate) : endDate;

  if (isFixedPriceProduct(product)) {
    return buildFixedResult(product, physicalStart, physicalEnd, quantity);
  }

  const start = billedWindow?.start ?? physicalStart;
  const end = billedWindow?.end ?? physicalEnd;
  const rateBased = isRateBasedProduct({ basePeriodMinutes: product.basePeriodMinutes });

  // Short-circuit: no seasonal pricing → use existing calculation
  if (!seasonalPricings.length || end <= start) {
    return buildNonSeasonalResult(product, rateBased, start, end, quantity, billedWindow);
  }

  // Check if any seasonal pricing actually overlaps with the reservation
  const zone = storeTimezone(product.timezone);
  const reservationStart = toDateKey(start, zone);
  const reservationEnd = toDateKey(end, zone);
  const hasOverlap = seasonalPricings.some(
    (sp) => sp.startDate <= reservationEnd && sp.endDate >= reservationStart,
  );

  if (!hasOverlap) {
    return buildNonSeasonalResult(product, rateBased, start, end, quantity, billedWindow);
  }

  // Build day-by-day segments
  const rawSegments = buildRawSegments(seasonalPricings, start, end, zone);

  // Calculate each segment
  const segments: PricingSegment[] = [];
  let totalSubtotal = 0;
  let totalOriginalSubtotal = 0;
  const totalMinutes = billedWindow
    ? billedWindowMinutes(billedWindow)
    : calculateDurationMinutes(start, end);
  const totalDuration = billedWindow
    ? billedWindowDuration(billedWindow, product.pricingMode)
    : calculateDuration(start, end, product.pricingMode);
  const elapsedMs = end.getTime() - start.getTime();
  let unroundedSubtotal = 0;
  let unroundedOriginalSubtotal = 0;

  for (let i = 0; i < rawSegments.length; i++) {
    const raw = rawSegments[i];

    // Compute the actual time boundaries for this segment:
    // - First segment starts at the reservation's actual start time
    // - Last segment ends at the reservation's actual end time
    // - Intermediate segments span full days (midnight to midnight)
    const segStart = i === 0 ? start : raw.firstDay;
    const segEnd = i === rawSegments.length - 1 ? end : raw.endDay;

    const sp = raw.seasonalPricing;
    const segBasePrice = sp ? sp.basePrice : product.basePrice;
    const segRates = sp ? sp.rates : product.rates;
    const segTiers = sp
      ? sp.tiers
      : product.tiers.map((t, idx) => ({
          ...t,
          id: t.id ?? "",
          displayOrder: t.displayOrder ?? idx,
        }));

    let subtotal: number;
    let originalSubtotal: number;
    const durationMinutes = billedWindow
      ? raw.days * 1440
      : (segEnd.getTime() - segStart.getTime()) / 60000;
    const share = billedWindow
      ? raw.days / billedWindow.days
      : (segEnd.getTime() - segStart.getTime()) / elapsedMs;

    if (rateBased) {
      const segPricing: RateBasedPricing = {
        basePrice: segBasePrice,
        basePeriodMinutes: product.basePeriodMinutes!,
        deposit: 0, // Deposit handled at the end, not per-segment
        pricingKind: product.pricingKind,
        rates: segRates,
        enforceStrictTiers: product.enforceStrictTiers,
        durationRounding: product.durationRounding,
      };

      const result = calculateRateBasedPrice(segPricing, totalMinutes, quantity);
      subtotal = result.subtotal;
      originalSubtotal = result.originalSubtotal;
    } else {
      const segPricing: ProductPricing = {
        basePrice: segBasePrice,
        deposit: 0,
        pricingKind: product.pricingKind,
        pricingMode: product.pricingMode,
        tiers: segTiers,
      };

      const result = calculateRentalPrice(segPricing, totalDuration, quantity);
      subtotal = result.subtotal;
      originalSubtotal = result.originalSubtotal;
    }

    // Allocate cents cumulatively so the displayed segments add up to the total.
    unroundedSubtotal += subtotal * share;
    unroundedOriginalSubtotal += originalSubtotal * share;
    subtotal = roundCurrency(roundCurrency(unroundedSubtotal) - totalSubtotal);
    originalSubtotal = roundCurrency(
      roundCurrency(unroundedOriginalSubtotal) - totalOriginalSubtotal,
    );
    const savings = roundCurrency(Math.max(0, originalSubtotal - subtotal));

    segments.push({
      startDate: segStart,
      endDate: segEnd,
      seasonalPricingId: sp?.id ?? null,
      seasonalPricingName: sp?.name ?? null,
      durationMinutes: Math.max(1, Math.ceil(durationMinutes)),
      subtotal: roundCurrency(subtotal),
      originalSubtotal: roundCurrency(originalSubtotal),
      savings,
    });

    totalSubtotal += subtotal;
    totalOriginalSubtotal += originalSubtotal;
  }

  const deposit = roundCurrency(product.deposit * quantity);

  return {
    segments,
    subtotal: roundCurrency(totalSubtotal),
    originalSubtotal: roundCurrency(totalOriginalSubtotal),
    savings: roundCurrency(Math.max(0, totalOriginalSubtotal - totalSubtotal)),
    deposit,
    total: roundCurrency(totalSubtotal + deposit),
    isSeasonal: segments.some((s) => s.seasonalPricingId !== null),
  };
}

/**
 * Build a SeasonalPriceResult from the existing non-seasonal calculation.
 * Used as a fast path when no seasonal pricing applies.
 */
function buildNonSeasonalResult(
  product: {
    timezone?: string;
    basePrice: number;
    basePeriodMinutes: number | null;
    deposit: number;
    pricingKind?: PricingKind;
    pricingMode: PricingMode;
    enforceStrictTiers: boolean;
    durationRounding?: "exact" | "ceil_day";
    tiers: Array<{
      id?: string;
      minDuration: number | null;
      discountPercent: number | null;
      displayOrder?: number;
    }>;
    rates: Rate[];
  },
  rateBased: boolean,
  start: Date,
  end: Date,
  quantity: number,
  billedWindow: BilledWindow | null | undefined,
): SeasonalPriceResult {
  let subtotal: number;
  let originalSubtotal: number;
  let durationMinutes: number;
  const deposit = roundCurrency(product.deposit * quantity);

  if (rateBased) {
    durationMinutes = billedWindow
      ? billedWindowMinutes(billedWindow)
      : calculateDurationMinutes(start, end);

    const pricing: RateBasedPricing = {
      basePrice: product.basePrice,
      basePeriodMinutes: product.basePeriodMinutes!,
      deposit: product.deposit,
      pricingKind: product.pricingKind,
      rates: product.rates,
      enforceStrictTiers: product.enforceStrictTiers,
      durationRounding: product.durationRounding,
    };

    const result = calculateRateBasedPrice(pricing, durationMinutes, quantity);
    subtotal = result.subtotal;
    originalSubtotal = result.originalSubtotal;
  } else {
    const duration = billedWindow
      ? billedWindowDuration(billedWindow, product.pricingMode)
      : calculateDuration(start, end, product.pricingMode);
    durationMinutes = billedWindow
      ? billedWindowMinutes(billedWindow)
      : (end.getTime() - start.getTime()) / (1000 * 60);

    const pricing: ProductPricing = {
      basePrice: product.basePrice,
      deposit: product.deposit,
      pricingKind: product.pricingKind,
      pricingMode: product.pricingMode,
      tiers: product.tiers.map((t, idx) => ({
        ...t,
        id: t.id ?? "",
        displayOrder: t.displayOrder ?? idx,
      })),
    };

    const result = calculateRentalPrice(pricing, duration, quantity);
    subtotal = result.subtotal;
    originalSubtotal = result.originalSubtotal;
  }

  const savings = roundCurrency(Math.max(0, originalSubtotal - subtotal));

  return {
    segments: [
      {
        startDate: start,
        endDate: end,
        seasonalPricingId: null,
        seasonalPricingName: null,
        durationMinutes: Math.max(1, Math.ceil(durationMinutes)),
        subtotal: roundCurrency(subtotal),
        originalSubtotal: roundCurrency(originalSubtotal),
        savings,
      },
    ],
    subtotal: roundCurrency(subtotal),
    originalSubtotal: roundCurrency(originalSubtotal),
    savings,
    deposit,
    total: roundCurrency(subtotal + deposit),
    isSeasonal: false,
  };
}

function buildFixedResult(
  product: {
    timezone?: string;
    basePrice: number;
    deposit: number;
    pricingMode: PricingMode;
  },
  start: Date,
  end: Date,
  quantity: number,
): SeasonalPriceResult {
  const result = calculateFixedPrice(product, quantity);

  return {
    segments: [
      {
        startDate: start,
        endDate: end,
        seasonalPricingId: null,
        seasonalPricingName: null,
        durationMinutes: 1,
        subtotal: result.subtotal,
        originalSubtotal: result.originalSubtotal,
        savings: 0,
      },
    ],
    subtotal: result.subtotal,
    originalSubtotal: result.originalSubtotal,
    savings: 0,
    deposit: result.deposit,
    total: result.total,
    isSeasonal: false,
  };
}
