import { formatInTimeZone } from "date-fns-tz";
import type { PickupDayUnbilledRule, PricingKind, PricingMode } from "@louez/types";

import { calculateDuration } from "./calculate";
import { storeDayOf, storeDayStart, storeTimezone } from "./store-days";

/**
 * Unbilled evening pickup: the period a rental is billed for when its pickup
 * day is not billed. Pure, so the server and the browser price a line with
 * the same window. Only the price reads it: the stock, the calendar, the
 * rental rules, the insurance, the delivery and the deposit keep the
 * physical period.
 */

const MINUTES_PER_DAY = 1440;

type Instant = Date | string;

/** The whole calendar days a rental is billed for, in the store's time zone. */
export interface BilledWindow {
  /** The start, store time, of the day after pickup: its midnight, unless daylight saving skips it. */
  start: Date;
  /** The start, store time, of the day after return. */
  end: Date;
  /** Calendar days billed: from the day after pickup through the return day. */
  days: number;
}

/**
 * What decides whether a line can be billed by calendar days. Every key is
 * required, so a caller states each one: a value it does not know makes the
 * line ineligible, never a day price by default.
 */
export interface BilledWindowProduct {
  pricingKind: PricingKind | null | undefined;
  pricingMode: PricingMode | null | undefined;
  basePeriodMinutes: number | null | undefined;
}

const toInstant = (value: Instant): Date => (typeof value === "string" ? new Date(value) : value);

/** Pickup and return days in the store's time zone, or null for an invalid instant. */
const localDays = (start: Instant, end: Instant, timezone: string | null | undefined) => {
  const pickup = toInstant(start);
  const back = toInstant(end);
  if (!Number.isFinite(pickup.getTime()) || !Number.isFinite(back.getTime())) return null;
  const zone = storeTimezone(timezone);
  return {
    zone,
    pickup,
    pickupDay: storeDayOf(pickup, zone),
    returnDay: storeDayOf(back, zone),
  };
};

/**
 * Whether a line can skip its pickup day: a duration price whose base period
 * is a day or more, a rate's base period when it has one, its pricing mode
 * otherwise. Hourly, half-day and flat-rate products always bill the
 * physical period, and so does a line that does not say how it is priced.
 */
export function isProductEligibleForPickupDayUnbilled(product: BilledWindowProduct): boolean {
  if (product.pricingKind !== "duration") return false;
  if (typeof product.basePeriodMinutes === "number" && product.basePeriodMinutes > 0) {
    return product.basePeriodMinutes >= MINUTES_PER_DAY;
  }
  return product.pricingMode === "day" || product.pricingMode === "week";
}

/**
 * Whether a reservation is a marketplace booking: made by the marketplace
 * (`source`), or through the storefront it sends its visitors to
 * (`salesChannel`). A marketplace booking always bills its pickup day: the
 * marketplace shows every store's prices over the real dates.
 */
export const isMarketplaceBooking = (booking: {
  source?: string | null;
  salesChannel?: string | null;
}): boolean => booking.source === "marketplace" || booking.salesChannel === "marketplace";

/**
 * What the store's rule decides for a new reservation: on when the rule is
 * on, the return falls on a later calendar day than the pickup, and the
 * pickup is at or after the cutoff time, both in the store's time zone.
 */
export function shouldApplyPickupDayUnbilled({
  start,
  end,
  timezone,
  rule,
}: {
  start: Instant;
  end: Instant;
  timezone?: string | null;
  rule?: PickupDayUnbilledRule | null;
}): boolean {
  if (!rule?.enabled) return false;
  const days = localDays(start, end, timezone);
  if (!days || days.returnDay <= days.pickupDay) return false;
  // "HH:mm" strings order as the times they write.
  return formatInTimeZone(days.pickup, days.zone, "HH:mm") >= rule.cutoffTime;
}

/**
 * The window a line is billed for when the reservation does not bill its
 * pickup day, or null when it bills its physical period: the flag is off,
 * the product is not eligible, or pickup and return fall on the same
 * calendar day (a rental is never billed zero days).
 *
 * The window runs from 00:00 on the day after pickup to 00:00 on the day
 * after return, store time, and counts calendar days, never 24-hour spans:
 * a day of 23 or 25 hours at a change of daylight saving time is one day.
 */
export function resolveBilledWindow({
  start,
  end,
  timezone,
  pickupDayUnbilled,
  product,
}: {
  start: Instant;
  end: Instant;
  timezone?: string | null;
  pickupDayUnbilled: boolean | null | undefined;
  product: BilledWindowProduct;
}): BilledWindow | null {
  if (pickupDayUnbilled !== true || !isProductEligibleForPickupDayUnbilled(product)) return null;
  const local = localDays(start, end, timezone);
  if (!local) return null;
  const days = local.returnDay - local.pickupDay;
  if (days < 1) return null;
  return {
    start: storeDayStart(local.pickupDay + 1, local.zone),
    end: storeDayStart(local.returnDay + 1, local.zone),
    days,
  };
}

/**
 * The window a whole reservation is billed for: the one of its lines that
 * can skip the pickup day, null when none can, so the pickup day changes no
 * price.
 */
export function resolveReservationBilledWindow({
  products,
  ...period
}: {
  start: Instant;
  end: Instant;
  timezone?: string | null;
  pickupDayUnbilled: boolean | null | undefined;
  products: readonly BilledWindowProduct[];
}): BilledWindow | null {
  const eligible = products.find(isProductEligibleForPickupDayUnbilled);
  return eligible ? resolveBilledWindow({ ...period, product: eligible }) : null;
}

/** The minutes a billed window prices: whole days of 24 hours, whatever the clock did. */
export function billedWindowMinutes(window: BilledWindow): number {
  return window.days * MINUTES_PER_DAY;
}

/** The periods of `pricingMode` a billed window counts, as `calculateDuration` counts a physical one. */
export function billedWindowDuration(window: BilledWindow, pricingMode: PricingMode): number {
  switch (pricingMode) {
    case "hour":
      return window.days * 24;
    case "week":
      return Math.ceil(window.days / 7);
    case "day":
    default:
      return window.days;
  }
}

/**
 * The periods a line bills over a rental: one for a flat rate, the billed
 * window's days when the pickup day is not billed, the physical period's
 * otherwise. A price typed per period, on a custom line or by hand, is
 * multiplied by it.
 */
export function billedPeriodCount({
  start,
  end,
  timezone,
  pickupDayUnbilled,
  pricingKind,
  pricingMode,
  basePeriodMinutes,
}: {
  start: Instant;
  end: Instant;
  timezone?: string | null;
  pickupDayUnbilled: boolean | null | undefined;
  pricingKind: PricingKind | null | undefined;
  pricingMode: PricingMode;
  /** The product's base period, when the line is a catalogue product's. */
  basePeriodMinutes?: number | null;
}): number {
  if (pricingKind === "fixed") return 1;
  const window = resolveBilledWindow({
    start,
    end,
    timezone,
    pickupDayUnbilled,
    product: { pricingKind, pricingMode, basePeriodMinutes },
  });
  return window
    ? billedWindowDuration(window, pricingMode)
    : calculateDuration(start, end, pricingMode);
}
