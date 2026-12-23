import { formatInTimeZone, toDate } from "date-fns-tz";

import { storeTimezone } from "./pricing/store-days";

type StoreTimezone = string | null | undefined;

/**
 * The instant a caller means. An ISO 8601 text without an offset is read on
 * the store's clock, a date alone as its midnight; anything else is already
 * an instant.
 */
export const toStoreInstant = (value: Date | string, timezone: StoreTimezone): Date =>
  toDate(value, { timeZone: storeTimezone(timezone) });

/** The day an instant falls on at the store, `YYYY-MM-DD`. */
export const toStoreDate = (instant: Date, timezone: StoreTimezone): string =>
  formatInTimeZone(instant, storeTimezone(timezone), "yyyy-MM-dd");

/** The time an instant reads on the store's clock, `HH:MM`. */
export const toStoreTime = (instant: Date, timezone: StoreTimezone): string =>
  formatInTimeZone(instant, storeTimezone(timezone), "HH:mm");

/** An instant on the store's clock, `YYYY-MM-DD HH:MM`. */
export const toStoreDateTime = (instant: Date, timezone: StoreTimezone): string =>
  formatInTimeZone(instant, storeTimezone(timezone), "yyyy-MM-dd HH:mm");
