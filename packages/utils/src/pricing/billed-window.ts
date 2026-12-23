import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { PickupDayUnbilledRule, PricingKind, PricingMode } from "@louez/types";

import { calculateDuration } from "./calculate";

/**
 * Unbilled evening pickup: the period a rental is billed for when its pickup
 * day is not billed. Pure, so the server and the browser price a line with
 * the same window. Only the price reads it: the stock, the calendar, the
 * rental rules, the insurance, the delivery and the deposit keep the
 * physical period.
 */

const MINUTES_PER_DAY = 1440;
const MS_PER_DAY = 86_400_000;
/** A store without a time zone reads its days in UTC, on the server and in the browser alike. */
const FALLBACK_TIMEZONE = "UTC";

type Instant = Date | string;

/** The whole calendar days a rental is billed for, in the store's time zone. */
export interface BilledWindow {
  /** 00:00, store time, on the day after pickup. */
  start: Date;
  /** 00:00, store time, on the day after return. */
  end: Date;
  /** Calendar days billed: from the day after pickup through the return day. */
  days: number;
}

/** What decides whether a line can be billed by calendar days. */
export interface BilledWindowProduct {
  pricingKind?: PricingKind | null;
  pricingMode?: PricingMode | null;
  basePeriodMinutes?: number | null;
}

const toInstant = (value: Instant): Date => (typeof value === "string" ? new Date(value) : value);

/** The day of `at` in `timezone`, counted in days since 1970-01-01. */
const localDayNumber = (at: Date, timezone: string): number => {
  const [year, month, day] = formatInTimeZone(at, timezone, "yyyy-MM-dd").split("-").map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
};

/** 00:00 in `timezone` on the day `dayNumber`. */
const localMidnight = (dayNumber: number, timezone: string): Date =>
  fromZonedTime(
    `${new Date(dayNumber * MS_PER_DAY).toISOString().slice(0, 10)}T00:00:00`,
    timezone,
  );

/** Pickup and return days in the store's time zone, or null for an invalid instant. */
const localDays = (start: Instant, end: Instant, timezone: string | null | undefined) => {
  const pickup = toInstant(start);
  const back = toInstant(end);
  if (!Number.isFinite(pickup.getTime()) || !Number.isFinite(back.getTime())) return null;
  const zone = timezone || FALLBACK_TIMEZONE;
  return {
    zone,
    pickup,
    pickupDay: localDayNumber(pickup, zone),
    returnDay: localDayNumber(back, zone),
  };
};

/**
 * Whether a line can skip its pickup day: a duration price whose base period
 * is a day or more. Hourly, half-day and flat-rate products always bill the
 * physical period.
 */
export function isProductEligibleForPickupDayUnbilled(product: BilledWindowProduct): boolean {
  if (product.pricingKind === "fixed") return false;
  if (typeof product.basePeriodMinutes === "number" && product.basePeriodMinutes > 0) {
    return product.basePeriodMinutes >= MINUTES_PER_DAY;
  }
  const mode = product.pricingMode ?? "day";
  return mode === "day" || mode === "week";
}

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
    start: localMidnight(local.pickupDay + 1, local.zone),
    end: localMidnight(local.returnDay + 1, local.zone),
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
  pricingKind?: PricingKind | null;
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
