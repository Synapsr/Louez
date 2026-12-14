import { format } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import type { ClosurePeriod, ClosureTimeMode, TimeRange } from "@louez/types";

/** Where a closure window ends when it runs to midnight: after every "HH:mm". */
const END_OF_DAY = "24:00";

/** A closed stretch of one store day, `from` included and `to` excluded, both "HH:mm". */
export interface ClosureWindow {
  from: string;
  to: string;
}

/** `YYYY-MM-DD` of a stored closure date, which older rows may keep as a full ISO string. */
const toDayKey = (value: string): string => value.slice(0, 10);

/** Day and "HH:mm" of an instant on the store's clock. */
const toStoreClock = (date: Date, timezone?: string): { day: string; time: string } =>
  timezone
    ? {
        day: formatInTimeZone(date, timezone, "yyyy-MM-dd"),
        time: formatInTimeZone(date, timezone, "HH:mm"),
      }
    : { day: format(date, "yyyy-MM-dd"), time: format(date, "HH:mm") };

/**
 * How a closure's hours read: `null` for whole days (no hours). A closure
 * with hours and no mode predates the choice and keeps its meaning: daily.
 */
export function getClosureTimeMode(period: ClosurePeriod): ClosureTimeMode | null {
  if (!period.startTime || !period.endTime) return null;
  return period.timeMode ?? "daily";
}

/** What one closure closes on `day` (`YYYY-MM-DD` on the store's clock), or `null`. */
function closureWindowOnDay(period: ClosurePeriod, day: string): ClosureWindow | null {
  if (!period.startDate || !period.endDate) return null;
  const startDay = toDayKey(period.startDate);
  const endDay = toDayKey(period.endDate);
  if (day < startDay || day > endDay) return null;

  const mode = getClosureTimeMode(period);
  if (mode === null) return { from: "00:00", to: END_OF_DAY };
  if (mode === "daily") return { from: period.startTime!, to: period.endTime! };
  return {
    from: day === startDay ? period.startTime! : "00:00",
    to: day === endDay ? period.endTime! : END_OF_DAY,
  };
}

/**
 * The stretches the closures close on `day` (`YYYY-MM-DD` on the store's
 * clock), soonest first. Each is `[from, to)`: a closure until 14:00 lets
 * the store open again at 14:00.
 */
export function getClosureWindowsOnDay(
  day: string,
  closurePeriods: ClosurePeriod[] | undefined,
): ClosureWindow[] {
  return (closurePeriods ?? [])
    .map((period) => closureWindowOnDay(period, day))
    .filter((window): window is ClosureWindow => window !== null && window.from < window.to)
    .sort((left, right) => left.from.localeCompare(right.from));
}

/**
 * The closure the store is in at `date`, read on the store's clock, or
 * `null`. Every check of "closed at this instant" goes through here.
 */
export function isInClosurePeriod(
  date: Date,
  closurePeriods: ClosurePeriod[] | undefined,
  timezone?: string,
): ClosurePeriod | null {
  if (!closurePeriods?.length) return null;
  const { day, time } = toStoreClock(date, timezone);
  return (
    closurePeriods.find((period) => {
      const window = closureWindowOnDay(period, day);
      return window !== null && time >= window.from && time < window.to;
    }) ?? null
  );
}

/** Whether the closures, together, leave nothing of `day` (`YYYY-MM-DD` on the store's clock). */
export function isClosedAllDay(day: string, closurePeriods: ClosurePeriod[] | undefined): boolean {
  let coveredUntil = "00:00";
  for (const window of getClosureWindowsOnDay(day, closurePeriods)) {
    if (window.from > coveredUntil) return false;
    if (window.to > coveredUntil) coveredUntil = window.to;
  }
  return coveredUntil === END_OF_DAY;
}

/** The opening ranges of `day` with what the closures close cut out. */
export function subtractClosures(
  ranges: TimeRange[],
  day: string,
  closurePeriods: ClosurePeriod[] | undefined,
): TimeRange[] {
  const windows = getClosureWindowsOnDay(day, closurePeriods);
  if (windows.length === 0) return ranges;

  const open: TimeRange[] = [];
  for (const range of ranges) {
    let cursor = range.openTime;
    for (const window of windows) {
      if (window.to <= cursor || window.from >= range.closeTime) continue;
      if (window.from > cursor) open.push({ openTime: cursor, closeTime: window.from });
      cursor = window.to;
      if (cursor >= range.closeTime) break;
    }
    if (cursor < range.closeTime) open.push({ openTime: cursor, closeTime: range.closeTime });
  }
  return open;
}
