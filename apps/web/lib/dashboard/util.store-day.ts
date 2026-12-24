import {
  addStoreDays,
  storeDayOf,
  storeDayStart,
  storeMonthStart,
  storeWeekStart,
  toStoreDate,
  toStoreTime,
} from "@louez/utils";

/** Same fallback as the rest of the store's date logic (exports, sales, extensions). */
const FALLBACK_TIMEZONE = "UTC";

export type TimeOfDay = "morning" | "afternoon" | "evening";

/**
 * The store's day, read on its own clock: "today", "this month" and the
 * greeting follow the store's timezone, never the server's.
 */
export interface StoreDay {
  timezone: string;
  now: Date;
  todayStart: Date;
  tomorrowStart: Date;
  monthStart: Date;
  timeOfDay: TimeOfDay;
}

export const resolveStoreTimezone = (timezone: string | null | undefined): string => {
  const candidate = timezone?.trim();
  if (!candidate) return FALLBACK_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: candidate }).format();
    return candidate;
  } catch {
    return FALLBACK_TIMEZONE;
  }
};

const getTimeOfDay = (hour: number): TimeOfDay => {
  if (hour >= 6 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
};

export const getStoreDay = (now: Date, timezone: string | null | undefined): StoreDay => {
  const resolved = resolveStoreTimezone(timezone);
  const today = storeDayOf(now, resolved);

  return {
    timezone: resolved,
    now,
    todayStart: storeDayStart(today, resolved),
    tomorrowStart: storeDayStart(today + 1, resolved),
    monthStart: storeDayStart(storeMonthStart(today), resolved),
    timeOfDay: getTimeOfDay(Number(toStoreTime(now, resolved).slice(0, 2))),
  };
};

/** The first instant of the day `offset` days after the store's today. */
export const getStoreDayStart = (day: StoreDay, offset: number): Date =>
  addStoreDays(day.now, offset, day.timezone);

/** Calendar days from the store's today to `date`: 0 today, 1 tomorrow, -1 yesterday. */
export const getStoreDayOffset = (day: StoreDay, date: Date): number =>
  storeDayOf(date, day.timezone) - storeDayOf(day.now, day.timezone);

/**
 * The first instant of the Monday opening the store's week that holds `date`:
 * weeks run Monday to Sunday, as in the planning and the reservations' week filter.
 */
export const getStoreWeekStart = (date: Date, timezone: string): Date =>
  storeDayStart(storeWeekStart(storeDayOf(date, timezone)), timezone);

/** Whether two moments fall in the same year on the store's clock. */
export const isSameStoreYear = (a: Date, b: Date, timezone: string): boolean =>
  toStoreDate(a, timezone).slice(0, 4) === toStoreDate(b, timezone).slice(0, 4);
