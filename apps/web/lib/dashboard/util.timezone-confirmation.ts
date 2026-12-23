import { getTimezoneOffset } from "date-fns-tz";

import { getCountryTimezones, resolveCountryTimezone } from "@louez/utils/country-timezone";

interface TimezoneToConfirm {
  /** The store's country. */
  country: string;
  /** The country's main zone, which nobody chose. */
  timezone: string;
  /** The browser's zone, null until it is known. */
  browserTimezone: string | null;
}

/**
 * Whether to ask that the zone a store got from its country is the right one:
 * the country has several, or the browser tells another time from one of the
 * country's overseas territories.
 */
export const shouldConfirmTimezone = (
  { country, timezone, browserTimezone }: TimezoneToConfirm,
  now: Date,
): boolean => {
  const ownClocks = getCountryTimezones(country).filter(({ territory }) => territory === null);
  if (ownClocks.length > 1) return true;
  const overseas = resolveCountryTimezone(country, browserTimezone);
  return overseas !== null && getTimezoneOffset(overseas, now) !== getTimezoneOffset(timezone, now);
};
