/**
 * Calendar days in a store's time zone, read the same way by the seasons and
 * by the billed window. A day is a count of days since 1970-01-01, so going
 * from one day to the next is arithmetic on dates, never clock arithmetic
 * across a change of daylight saving time.
 *
 * The store's clock is read by Intl, in the store's zone alone. A Date that
 * carries the store's wall time in the runtime's zone moves by an hour when that
 * time falls in the runtime's own daylight saving gap: the same rental would
 * cost one price on the server and another in a browser.
 */

const MS_PER_DAY = 86_400_000;

/** A store without a time zone reads its days in UTC, on the server and in the browser alike. */
export const storeTimezone = (timezone: string | null | undefined): string => timezone || "UTC";

const clockFormats = new Map<string, Intl.DateTimeFormat>();

const clockFormat = (timezone: string): Intl.DateTimeFormat => {
  const known = clockFormats.get(timezone);
  if (known) return known;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  clockFormats.set(timezone, format);
  return format;
};

/**
 * What a clock in `timezone` shows at `at`, to the millisecond, written the
 * way `Date.UTC` writes that date and time.
 */
function wallTimeOf(at: Date, timezone: string): number {
  const parts = clockFormat(timezone).formatToParts(at);
  const field = (type: "year" | "month" | "day" | "hour" | "minute" | "second") =>
    Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(
    field("year"),
    field("month") - 1,
    field("day"),
    field("hour"),
    field("minute"),
    field("second"),
    at.getUTCMilliseconds(),
  );
}

/** The calendar day of `at` in `timezone`. */
export const storeDayOf = (at: Date, timezone: string): number =>
  Math.floor(wallTimeOf(at, timezone) / MS_PER_DAY);

/** The time of day of `at` in `timezone`, `HH:mm`, as a cutoff time writes it. */
export const storeTimeOf = (at: Date, timezone: string): string =>
  new Date(wallTimeOf(at, timezone)).toISOString().slice(11, 16);

/** The time of day of `at` in `timezone`, in milliseconds since its midnight. */
export const storeTimeOfDay = (at: Date, timezone: string): number =>
  wallTimeOf(at, timezone) - storeDayOf(at, timezone) * MS_PER_DAY;

/**
 * The days of 24 hours started from `from` to `to` on the store's clock: one
 * as soon as `to` is past `from`, two once the clock shows a later time than
 * `from` on the day after, and so on. A day of 23 or 25 hours at a change of
 * daylight saving time is one day.
 */
export function startedDaysBetween(
  from: Date,
  to: Date,
  timezone: string | null | undefined,
): number {
  if (!(to.getTime() > from.getTime())) return 0;
  const zone = storeTimezone(timezone);
  return Math.max(1, Math.ceil((wallTimeOf(to, zone) - wallTimeOf(from, zone)) / MS_PER_DAY));
}

/** The offset from UTC of `timezone` at `at`, in milliseconds, read from its clock. */
export const storeOffsetAt = (at: Date, timezone: string): number =>
  wallTimeOf(at, timezone) - at.getTime();

/** The day a date names, `YYYY-MM-DD`; `NaN` when the calendar has no such date. */
export const storeDayFrom = (date: string): number => {
  const day = Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY;
  return Number.isNaN(day) || storeDayKey(day) !== date ? Number.NaN : day;
};

/** The day a date picker means by `date`: the one it shows in the runtime's own zone. */
export const pickedDayOf = (date: Date): number =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY;

/** The day's weekday, 0 on Sunday, as a store's opening hours count them. */
export const storeWeekday = (day: number): number => new Date(day * MS_PER_DAY).getUTCDay();

/** The Monday of the week `day` falls in: a store's weeks run Monday to Sunday. */
export const storeWeekStart = (day: number): number => day - ((storeWeekday(day) + 6) % 7);

/** The first day of the month `months` after the one `day` falls in. */
export const storeMonthStart = (day: number, months = 0): number => {
  const date = new Date(day * MS_PER_DAY);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1) / MS_PER_DAY;
};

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
  const utcMidnight = day * MS_PER_DAY;
  // Midnight read on the offset in effect the day before, on the day itself
  // and the day after: the earliest that starts the day is its start.
  const midnightOn = (around: number) =>
    new Date(utcMidnight - storeOffsetAt(new Date(around), timezone));
  const midnight = midnightOn(utcMidnight - MS_PER_DAY);
  const starts = [midnight, midnightOn(utcMidnight), midnightOn(utcMidnight + MS_PER_DAY)]
    .filter((at) => startsDay(at, day, timezone))
    .sort((a, b) => a.getTime() - b.getTime());
  return starts[0] ?? midnight;
}

/**
 * The instant a clock in `timezone` shows `timeOfDay` (milliseconds since
 * midnight) on `day`: the first of the two when a change of daylight saving
 * time repeats it, moved on by the change when it skips it.
 */
export function storeInstantAt(day: number, timeOfDay: number, timezone: string): Date {
  const wallTime = day * MS_PER_DAY + timeOfDay;
  if (Number.isNaN(wallTime)) return new Date(Number.NaN);
  const readOn = (around: number) => new Date(wallTime - storeOffsetAt(new Date(around), timezone));
  const before = readOn(wallTime - MS_PER_DAY);
  const exact = [before, readOn(wallTime + MS_PER_DAY)]
    .filter((at) => wallTimeOf(at, timezone) === wallTime)
    .sort((a, b) => a.getTime() - b.getTime());
  return exact[0] ?? before;
}
