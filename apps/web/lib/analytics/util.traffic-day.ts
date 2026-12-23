import { formatInTimeZone } from "date-fns-tz";

import { storeDayKey } from "@/lib/dashboard/util.store-day";

/**
 * The hour, on the store's clock, its traffic of the day before is rolled up
 * at: past every daylight saving change, so each day has it exactly once.
 */
const ROLLUP_HOUR = "03";

/** Whether the store's clock reads the rollup hour, on a tick that comes once an hour. */
export const isTrafficRollupHour = (now: Date, timezone: string): boolean =>
  formatInTimeZone(now, timezone, "HH") === ROLLUP_HOUR;

/**
 * The key of a store's day in the daily rollups: midnight UTC of the calendar
 * day, whatever the zone the store had when the day was rolled up.
 */
export const toTrafficDay = (date: Date, timezone: string): Date =>
  new Date(`${storeDayKey(date, timezone)}T00:00:00Z`);
