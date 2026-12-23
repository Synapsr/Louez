/**
 * Calendar days in a store's time zone, read the same way by the seasons and
 * by the billed window. A day is a count of days since 1970-01-01, so going
 * from one day to the next is arithmetic on dates, never clock arithmetic
 * across a change of daylight saving time.
 *
 * The store's clock is read by Intl, in the store's zone alone. A Date that
 * carries the store's wall time in the runtime's zone, as date-fns-tz's
 * `toZonedTime` and `formatInTimeZone` build one, moves by an hour when that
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

/** The date and time a clock in `timezone` shows at `at`, to the second. */
function clockAt(at: Date, timezone: string) {
  const parts = clockFormat(timezone).formatToParts(at);
  const field = (type: "year" | "month" | "day" | "hour" | "minute" | "second") =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: field("year"),
    month: field("month"),
    day: field("day"),
    hour: field("hour"),
    minute: field("minute"),
    second: field("second"),
  };
}

/** The calendar day of `at` in `timezone`. */
export function storeDayOf(at: Date, timezone: string): number {
  const clock = clockAt(at, timezone);
  return Date.UTC(clock.year, clock.month - 1, clock.day) / MS_PER_DAY;
}

/** The time of day of `at` in `timezone`, `HH:mm`, as a cutoff time writes it. */
export function storeTimeOf(at: Date, timezone: string): string {
  const { hour, minute } = clockAt(at, timezone);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** The offset from UTC of `timezone` at `at`, in milliseconds, read from its clock. */
const offsetAt = (at: Date, timezone: string): number => {
  const clock = clockAt(at, timezone);
  const shown = Date.UTC(
    clock.year,
    clock.month - 1,
    clock.day,
    clock.hour,
    clock.minute,
    clock.second,
    at.getUTCMilliseconds(),
  );
  return shown - at.getTime();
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
    new Date(utcMidnight - offsetAt(new Date(around), timezone));
  const midnight = midnightOn(utcMidnight - MS_PER_DAY);
  const starts = [midnight, midnightOn(utcMidnight), midnightOn(utcMidnight + MS_PER_DAY)]
    .filter((at) => startsDay(at, day, timezone))
    .sort((a, b) => a.getTime() - b.getTime());
  return starts[0] ?? midnight;
}
