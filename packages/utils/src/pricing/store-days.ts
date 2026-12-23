import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/**
 * Calendar days in a store's time zone, read the same way by the seasons and
 * by the billed window. A day is a count of days since 1970-01-01, so going
 * from one day to the next is arithmetic on dates, never clock arithmetic
 * across a change of daylight saving time.
 */

const MS_PER_DAY = 86_400_000;

/** A store without a time zone reads its days in UTC, on the server and in the browser alike. */
export const storeTimezone = (timezone: string | null | undefined): string => timezone || "UTC";

/** The calendar day of `at` in `timezone`. */
export function storeDayOf(at: Date, timezone: string): number {
  const [year, month, day] = formatInTimeZone(at, timezone, "yyyy-MM-dd").split("-").map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** The offset from UTC of `timezone` at `at`, in milliseconds, read from its wall clock. */
const offsetAt = (at: Date, timezone: string): number =>
  Date.parse(`${formatInTimeZone(at, timezone, "yyyy-MM-dd'T'HH:mm:ss.SSS")}Z`) - at.getTime();

/** The day's date, `YYYY-MM-DD`, as a season writes its bounds. */
export const storeDayKey = (day: number): string =>
  new Date(day * MS_PER_DAY).toISOString().slice(0, 10);

/** Whether `day` starts at `at`: `at` falls on it, the instant before on the day before. */
const startsDay = (at: Date, day: number, timezone: string): boolean =>
  storeDayOf(at, timezone) === day && storeDayOf(new Date(at.getTime() - 1), timezone) === day - 1;

/**
 * The first instant of `day` in `timezone`: its midnight; the end of the gap
 * when a change of daylight saving time skips midnight, as it does in
 * America/Santiago; the first of two midnights when it repeats one.
 */
export function storeDayStart(day: number, timezone: string): Date {
  const midnight = fromZonedTime(`${storeDayKey(day)}T00:00:00`, timezone);
  if (startsDay(midnight, day, timezone)) return midnight;
  // Midnight read on the offset in effect the day before, and on the one in
  // effect the day after: the earliest that starts the day is its start.
  const utcMidnight = day * MS_PER_DAY;
  const starts = [utcMidnight - MS_PER_DAY, utcMidnight + MS_PER_DAY]
    .map((around) => new Date(utcMidnight - offsetAt(new Date(around), timezone)))
    .filter((at) => startsDay(at, day, timezone))
    .sort((a, b) => a.getTime() - b.getTime());
  return starts[0] ?? midnight;
}
