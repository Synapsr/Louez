import { COUNTRY_TERRITORIES, COUNTRY_TIMEZONES, TIMEZONE_ALIASES } from "./country-timezones";

/** One of the clocks a country's stores can run on. */
export interface CountryTimezone {
  timezone: string;
  /** ISO code of the overseas territory it belongs to, null in the country itself. */
  territory: string | null;
}

const canonicalTimezone = (timezone: string): string => TIMEZONE_ALIASES[timezone] ?? timezone;

const countryClocks = (country: string) =>
  [country, ...(COUNTRY_TERRITORIES[country] ?? [])].flatMap((code) =>
    (COUNTRY_TIMEZONES[code] ?? []).map((zones) => ({
      zones,
      territory: code === country ? null : code,
    })),
  );

/** Whether two names say the same IANA zone, one of them possibly a former name. */
export const isSameTimezone = (first: string, second: string): boolean =>
  canonicalTimezone(first) === canonicalTimezone(second);

/** The zones of a country that tell the same time as this one, itself included. */
export const getSameClockTimezones = (timezone: string): readonly string[] => {
  const canonical = canonicalTimezone(timezone);
  return (
    Object.values(COUNTRY_TIMEZONES)
      .flat()
      .find((zones) => zones.includes(canonical)) ?? [timezone]
  );
};

/** The main time zone of a country, UTC for a code that is not a country's. */
export const getTimezoneForCountry = (country: string): string =>
  COUNTRY_TIMEZONES[country]?.[0]?.[0] ?? "UTC";

/**
 * A zone under its current name when it belongs to the country or to one of
 * its territories, null otherwise.
 */
export const resolveCountryTimezone = (
  country: string,
  timezone: string | null | undefined,
): string | null => {
  if (!timezone) return null;
  const canonical = canonicalTimezone(timezone);
  return countryClocks(country).some(({ zones }) => zones.includes(canonical)) ? canonical : null;
};

/** The zone to suggest in a country: the preferred one when the country has it, else its main one. */
export const suggestCountryTimezone = (
  country: string,
  preferred: string | null | undefined,
): string => resolveCountryTimezone(country, preferred) ?? getTimezoneForCountry(country);

/**
 * The time zones to choose from in a country, its main one first, then its
 * territories'. Zones that share a clock count once, under the name of
 * `current` when it is one of them.
 */
export const getCountryTimezones = (
  country: string,
  current?: string | null,
): CountryTimezone[] => {
  const canonical = current ? canonicalTimezone(current) : null;
  return countryClocks(country).flatMap(({ zones, territory }) => {
    const timezone = zones.find((zone) => zone === canonical) ?? zones[0];
    return timezone ? [{ timezone, territory }] : [];
  });
};
