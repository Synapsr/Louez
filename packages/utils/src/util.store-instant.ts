import {
  storeDayFrom,
  storeDayKey,
  storeDayOf,
  storeDayStart,
  storeInstantAt,
  storeMonthStart,
  storeTimeOf,
  storeTimeOfDay,
  storeTimezone,
} from "./pricing/store-days";

type StoreTimezone = string | null | undefined;

/** ISO 8601 without an offset: a date alone, or with its time. */
const LOCAL_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?$/;

/** ISO 8601 with its offset: an instant, whatever the store. */
const ZONED_ISO = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * The instant a caller means. An ISO 8601 text without an offset is read on
 * the store's clock, a date alone as the first instant of its day; anything
 * else is already an instant. A text that is neither gives an invalid date.
 */
export const toStoreInstant = (value: Date | string, timezone: StoreTimezone): Date => {
  if (typeof value !== "string") return value;
  // The runtime's own parser reads 30 February as 2 March.
  const day = storeDayFrom(value.slice(0, 10));
  if (Number.isNaN(day)) return new Date(Number.NaN);
  const local = LOCAL_ISO.exec(value);
  if (!local) return new Date(ZONED_ISO.test(value) ? value : Number.NaN);

  const time = local[1];
  const zone = storeTimezone(timezone);
  return time
    ? storeInstantAt(day, Date.parse(`1970-01-01T${time}Z`), zone)
    : storeDayStart(day, zone);
};

/** The day an instant falls on at the store, `YYYY-MM-DD`. */
export const toStoreDate = (instant: Date, timezone: StoreTimezone): string =>
  storeDayKey(storeDayOf(instant, storeTimezone(timezone)));

/** The time an instant reads on the store's clock, `HH:MM`. */
export const toStoreTime = (instant: Date, timezone: StoreTimezone): string =>
  storeTimeOf(instant, storeTimezone(timezone));

/** An instant on the store's clock, `YYYY-MM-DD HH:MM`. */
export const toStoreDateTime = (instant: Date, timezone: StoreTimezone): string =>
  `${toStoreDate(instant, timezone)} ${toStoreTime(instant, timezone)}`;

/** The first instant of the day `days` after the one `instant` falls on at the store. */
export const addStoreDays = (instant: Date, days: number, timezone: StoreTimezone): Date => {
  const zone = storeTimezone(timezone);
  return storeDayStart(storeDayOf(instant, zone) + days, zone);
};

/** The same time of day, `days` calendar days after `instant`, on the store's clock. */
export const shiftStoreDays = (instant: Date, days: number, timezone: StoreTimezone): Date => {
  const zone = storeTimezone(timezone);
  return storeInstantAt(storeDayOf(instant, zone) + days, storeTimeOfDay(instant, zone), zone);
};

/**
 * The same day of the month and time of day, `months` after `instant`, on the
 * store's clock: the 31st becomes the last day of a shorter month.
 */
export const shiftStoreMonths = (instant: Date, months: number, timezone: StoreTimezone): Date => {
  const zone = storeTimezone(timezone);
  const day = storeDayOf(instant, zone);
  const monthStart = storeMonthStart(day, months);
  const sameDay = monthStart + (day - storeMonthStart(day));
  const lastDay = storeMonthStart(day, months + 1) - 1;
  return storeInstantAt(Math.min(sameDay, lastDay), storeTimeOfDay(instant, zone), zone);
};
