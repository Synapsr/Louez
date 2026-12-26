import type { Country } from "@louez/utils/countries";
import {
  getCountryTimezones,
  isSameTimezone,
  resolveCountryTimezone,
} from "@louez/utils/country-timezone";

export const ONBOARDING_FALLBACK_COUNTRY = "FR";

const LANGUAGE_TO_COUNTRY: Record<string, string> = {
  fr: "FR",
  en: "US",
  de: "DE",
  es: "ES",
  it: "IT",
  nl: "NL",
  pl: "PL",
  zh: "CN",
  ja: "JP",
  ru: "RU",
  id: "ID",
  ko: "KR",
  pt: "PT",
};

export interface BrowserCountryDetection {
  country: string;
  source: "timezone" | "locale-region" | "language-map" | "fallback";
  localeCandidates: string[];
  timezone: string | null;
  matchedLocaleRegion: string | null;
}

function extractRegionCode(locale: string): string | null {
  const normalizedLocale = locale.replace("_", "-");

  try {
    const region = new Intl.Locale(normalizedLocale).region;
    return region?.toUpperCase() ?? null;
  } catch {
    const parts = normalizedLocale.split("-");
    const possibleRegion = parts.at(-1)?.toUpperCase();

    if (!possibleRegion || possibleRegion.length !== 2) {
      return null;
    }

    return possibleRegion;
  }
}

function getBrowserLocaleCandidates(): string[] {
  if (typeof navigator === "undefined") return [];

  return [navigator.language, ...(navigator.languages ?? [])].filter((locale): locale is string =>
    Boolean(locale),
  );
}

export function getBrowserTimezone(): string | null {
  if (typeof Intl === "undefined") return null;

  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

/** Offered as a country of its own, a territory comes before the country it belongs to. */
function getCountryFromTimezone(
  timezone: string | null,
  countries: readonly Country[],
): string | null {
  if (!timezone) return null;

  const matches = countries.filter(({ code }) => resolveCountryTimezone(code, timezone));
  const own = matches.find(({ code }) =>
    getCountryTimezones(code, timezone).some(
      (zone) => zone.territory === null && isSameTimezone(zone.timezone, timezone),
    ),
  );
  return (own ?? matches[0])?.code ?? null;
}

/** The visitor's country among the ones offered (`countries`): never one the form cannot save. */
export function detectCountryFromBrowser(countries: readonly Country[]): BrowserCountryDetection {
  const isOffered = (code: string) => countries.some((country) => country.code === code);
  const localeCandidates = getBrowserLocaleCandidates();
  const timezone = getBrowserTimezone();
  const timezoneCountry = getCountryFromTimezone(timezone, countries);

  if (timezoneCountry) {
    return {
      country: timezoneCountry,
      source: "timezone",
      localeCandidates,
      timezone,
      matchedLocaleRegion: null,
    };
  }

  for (const locale of localeCandidates) {
    const regionCode = extractRegionCode(locale);
    if (regionCode && isOffered(regionCode)) {
      return {
        country: regionCode,
        source: "locale-region",
        localeCandidates,
        timezone,
        matchedLocaleRegion: regionCode,
      };
    }
  }

  const primaryLanguage = localeCandidates[0]?.split(/[-_]/)[0]?.toLowerCase();
  const languageCountry = primaryLanguage ? LANGUAGE_TO_COUNTRY[primaryLanguage] : null;

  if (languageCountry && isOffered(languageCountry)) {
    return {
      country: languageCountry,
      source: "language-map",
      localeCandidates,
      timezone,
      matchedLocaleRegion: null,
    };
  }

  return {
    country: ONBOARDING_FALLBACK_COUNTRY,
    source: "fallback",
    localeCandidates,
    timezone,
    matchedLocaleRegion: null,
  };
}

/** Midwinter and midsummer: two zones that agree on both run the same clock all year. */
const CLOCK_INSTANTS = [new Date("2026-01-15T12:00:00Z"), new Date("2026-07-15T12:00:00Z")];

const isSameClock = (first: string, second: string): boolean => {
  const localTime = (timezone: string, instant: Date) =>
    instant.toLocaleString("en-GB", { timeZone: timezone });
  try {
    return CLOCK_INSTANTS.every(
      (instant) => localTime(first, instant) === localTime(second, instant),
    );
  } catch {
    // A zone this browser does not know yet.
    return false;
  }
};

/**
 * The country a new store starts in, among the ones offered (`countries`): the one of
 * the request's IP address, unless the browser's clock belongs to another one. A VPN moves the address, not the
 * clock.
 *
 * A neighbour's zone on the same clock does not overrule the address: a computer
 * may well say Paris in Brussels, or Berlin in Zurich.
 */
export function detectStoreCountry(
  requestCountry: string | null,
  countries: readonly Country[],
): string {
  if (!requestCountry) return detectCountryFromBrowser(countries).country;

  const timezone = getBrowserTimezone();
  if (!timezone || resolveCountryTimezone(requestCountry, timezone)) return requestCountry;

  const isLocalClock = getCountryTimezones(requestCountry).some(
    (clock) => clock.territory === null && isSameClock(clock.timezone, timezone),
  );
  if (isLocalClock) return requestCountry;

  return getCountryFromTimezone(timezone, countries) ?? requestCountry;
}

export function getBrowserLanguage(): string {
  const localeCandidate = getBrowserLocaleCandidates()[0] ?? "fr";
  return localeCandidate.split(/[-_]/)[0]?.toLowerCase() || "fr";
}
