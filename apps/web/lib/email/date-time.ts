import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";
import type { EmailLocale } from "./i18n";
import { getTimezoneForCountry } from "@louez/utils/country-timezone";

export function resolveStoreTimezone(
  timezone?: string | null,
  countryCode?: string | null,
): string {
  if (timezone && timezone.trim().length > 0) {
    return timezone;
  }

  if (countryCode && countryCode.trim().length > 0) {
    return getTimezoneForCountry(countryCode);
  }

  return "UTC";
}

export function formatEmailDateInStoreTimezone(
  date: Date,
  locale: EmailLocale,
  pattern: string,
  timezone?: string | null,
  countryCode?: string | null,
): string {
  const resolvedTimezone = resolveStoreTimezone(timezone, countryCode);
  return formatStoreDate(date, resolvedTimezone, pattern, locale);
}

export function getStoreTimezoneLabel(
  date: Date,
  timezone?: string | null,
  countryCode?: string | null,
): string {
  const resolvedTimezone = resolveStoreTimezone(timezone, countryCode);

  try {
    // The numeric UTC offset is locale-invariant, but the formatter requires
    // callers to make that choice explicit so human-readable dates cannot fall
    // back silently.
    const offset = formatStoreDate(date, resolvedTimezone, "xxx", "en");
    return `${resolvedTimezone} (UTC${offset})`;
  } catch {
    return "UTC (UTC+00:00)";
  }
}

/**
 * The rental's days as one short range in the store's timezone, as the
 * language writes it ("6–9 août 2026", "6 – 9 August 2026"): the year and month
 * said once when both ends share them.
 */
export function formatEmailDateRange(
  startDate: Date,
  endDate: Date,
  locale: EmailLocale,
  timezone?: string | null,
  countryCode?: string | null,
): string {
  return new Intl.DateTimeFormat(resolveFormatLocale(locale).intl, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: resolveStoreTimezone(timezone, countryCode),
  }).formatRange(startDate, endDate);
}
