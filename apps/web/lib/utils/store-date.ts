/**
 * Centralized timezone-aware date formatting for Louez.
 *
 * All date+time formatting across the app should go through this module.
 * It reads dates on the store's clock, never the server's or the browser's:
 * a TZDate answers in its own zone, so a daylight saving change of the runtime
 * cannot move the time shown.
 *
 * Usage:
 *   import { formatStoreDate, DATE_FORMATS } from '@/lib/utils/store-date'
 *   formatStoreDate(date, timezone, 'SHORT_DATETIME', locale)
 *   formatStoreDate(date, timezone, "d MMM yyyy 'à' HH:mm", locale) // custom pattern
 */

// eslint-disable-next-line no-restricted-imports
import { format } from "date-fns";
import { TZDate } from "@date-fns/tz";
import { clockTimeOptions } from "@/lib/i18n/clock-time";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";

const DEFAULT_TIMEZONE = "UTC";

/**
 * Named format presets covering every pattern used across the codebase.
 * Prefer these over raw format strings for consistency and discoverability.
 */
export const DATE_FORMATS = {
  /** "lundi 5 janvier 2026 à 14:00" — confirmation pages, full display */
  FULL_DATETIME: "EEEE d MMMM yyyy 'à' HH:mm",

  /** "lun. 5 janv. à 14:00" — dashboard period summary, reservation detail */
  SHORT_DATETIME: "EEE d MMM 'à' HH:mm",

  /** "lun. 5 janv. 2026 à 14:00" — a period's ends, where the full day does not fit */
  SHORT_DATETIME_WITH_YEAR: "EEE d MMM yyyy 'à' HH:mm",

  /** "05 janv. 2026 14:00" — activity timeline, audit logs */
  COMPACT_DATETIME: "dd MMM yyyy HH:mm",

  /** "05/01/26 14:00" — payment summary, compact timestamps */
  TIMESTAMP: "dd/MM/yy HH:mm",

  /** "5 janv. 2026 à 14:00" — online payment status */
  DATE_AT_TIME: "d MMM yyyy 'à' HH:mm",

  /** "5 janv. à 14:00" — short date at time */
  SHORT_DATE_AT_TIME: "d MMM 'à' HH:mm",

  /** "5 janv. 14:00" — date range elements */
  RANGE_ELEMENT: "d MMM HH:mm",

  /** "14:00" — time only */
  TIME_ONLY: "HH:mm",

  /** "lundi 5 janvier 2026" — PDF full date (no time) */
  FULL_DATE: "EEEE d MMMM yyyy",

  /** "5 janvier 2026" — PDF medium date */
  MEDIUM_DATE: "d MMMM yyyy",

  /** "05 janv. 2026" — short date with year */
  SHORT_DATE: "dd MMM yyyy",

  /** "5 janv." — shortest date, used in pickers and ranges */
  SHORTEST_DATE: "d MMM",

  /** "lun. 5 janv." — a day of a rental, read down a list */
  WEEKDAY_DATE: "EEE d MMM",

  /** "lun. 5 janv. 2026" — a date-only field, where the full day does not fit */
  WEEKDAY_DATE_WITH_YEAR: "EEE d MMM yyyy",

  /** "lundi 05 janvier" — day name + date */
  DAY_AND_DATE: "EEEE dd MMMM",

  /** "05/01" — compact date */
  COMPACT_DATE: "dd/MM",

  /** "5 janvier 2026 à 14:00:00" — PDF precise datetime */
  PRECISE_DATETIME: "d MMMM yyyy 'à' HH:mm:ss",
} as const;

export type DateFormatPreset = keyof typeof DATE_FORMATS;

const LOCALIZED_DATE_TIME_PARTS: Partial<Record<DateFormatPreset, { date: string; time: string }>> =
  {
    FULL_DATETIME: { date: "EEEE d MMMM yyyy", time: "HH:mm" },
    SHORT_DATETIME: { date: "EEE d MMM", time: "HH:mm" },
    SHORT_DATETIME_WITH_YEAR: { date: "EEE d MMM yyyy", time: "HH:mm" },
    DATE_AT_TIME: { date: "d MMM yyyy", time: "HH:mm" },
    SHORT_DATE_AT_TIME: { date: "d MMM", time: "HH:mm" },
    PRECISE_DATETIME: { date: "d MMMM yyyy", time: "HH:mm:ss" },
  };

// date-fns' localized patterns retain year/month/day order in CJK languages.
// The short day follows the date in brackets, as calendars there print it: "08/27 (木)".
const CJK_DATE_FORMATS: Record<DateFormatPreset, string> = {
  FULL_DATETIME: "PPPP HH:mm",
  SHORT_DATETIME: "MM/dd (EEE) HH:mm",
  SHORT_DATETIME_WITH_YEAR: "PP (EEE) HH:mm",
  COMPACT_DATETIME: "P HH:mm",
  TIMESTAMP: "P HH:mm",
  DATE_AT_TIME: "PPP HH:mm",
  SHORT_DATE_AT_TIME: "PP HH:mm",
  RANGE_ELEMENT: "PP HH:mm",
  TIME_ONLY: "HH:mm",
  FULL_DATE: "PPPP",
  MEDIUM_DATE: "PPP",
  SHORT_DATE: "PP",
  SHORTEST_DATE: "MM/dd",
  WEEKDAY_DATE: "MM/dd (EEE)",
  WEEKDAY_DATE_WITH_YEAR: "PP (EEE)",
  DAY_AND_DATE: "MM/dd EEEE",
  COMPACT_DATE: "MM/dd",
  PRECISE_DATETIME: "PPP HH:mm:ss",
};

// en-US puts the month first and reads a 12-hour clock: "Sun, Jul 4 at 2:00 PM".
const EN_US_DATE_FORMATS: Record<DateFormatPreset, string> = {
  FULL_DATETIME: "EEEE, MMMM d, yyyy 'at' h:mm a",
  SHORT_DATETIME: "EEE, MMM d 'at' h:mm a",
  SHORT_DATETIME_WITH_YEAR: "EEE, MMM d, yyyy 'at' h:mm a",
  COMPACT_DATETIME: "MMM d, yyyy h:mm a",
  TIMESTAMP: "MM/dd/yy h:mm a",
  DATE_AT_TIME: "MMM d, yyyy 'at' h:mm a",
  SHORT_DATE_AT_TIME: "MMM d 'at' h:mm a",
  RANGE_ELEMENT: "MMM d, h:mm a",
  TIME_ONLY: "h:mm a",
  FULL_DATE: "EEEE, MMMM d, yyyy",
  MEDIUM_DATE: "MMMM d, yyyy",
  SHORT_DATE: "MMM d, yyyy",
  SHORTEST_DATE: "MMM d",
  WEEKDAY_DATE: "EEE, MMM d",
  WEEKDAY_DATE_WITH_YEAR: "EEE, MMM d, yyyy",
  DAY_AND_DATE: "EEEE, MMMM d",
  COMPACT_DATE: "MM/dd",
  PRECISE_DATETIME: "MMMM d, yyyy 'at' h:mm:ss a",
};

/** Presets written out for the date-fns locales whose order or clock the defaults get wrong. */
const REGIONAL_DATE_FORMATS: Record<string, Record<DateFormatPreset, string>> = {
  "zh-CN": CJK_DATE_FORMATS,
  ja: CJK_DATE_FORMATS,
  ko: CJK_DATE_FORMATS,
  "en-US": EN_US_DATE_FORMATS,
};

const isDateFormatPreset = (value: string): value is DateFormatPreset => value in DATE_FORMATS;

/** Whether the locale reads the month before the day ("Jul 4", not "4 Jul"). */
const isMonthFirst = (locale: string) => resolveFormatLocale(locale).dateFns.code === "en-US";

/**
 * Format a date in the store's timezone.
 *
 * This is THE function to use for all date+time formatting in Louez.
 * Accepts either a named preset or a custom date-fns format pattern.
 *
 * @param date      Date object or ISO string (typically UTC from database)
 * @param timezone  IANA timezone string (e.g. 'Europe/Paris'). Falls back gracefully if undefined.
 * @param preset    A key from DATE_FORMATS, or a custom date-fns format string
 * @param locale    Active UI locale. Required so callers cannot silently fall back to French.
 */
export function formatStoreDate(
  date: Date | string,
  timezone: string | undefined | null,
  preset: DateFormatPreset | (string & {}),
  locale: string,
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const dateFnsLocale = resolveFormatLocale(locale).dateFns;
  const localizedParts = isDateFormatPreset(preset) ? LOCALIZED_DATE_TIME_PARTS[preset] : undefined;
  const localizedDateTimePattern = localizedParts
    ? dateFnsLocale.formatLong?.dateTime({ width: "long" })
    : undefined;
  const regionalPattern = isDateFormatPreset(preset)
    ? REGIONAL_DATE_FORMATS[dateFnsLocale.code ?? ""]?.[preset]
    : undefined;
  const localePattern =
    regionalPattern ??
    (localizedParts && localizedDateTimePattern
      ? localizedDateTimePattern
          .replace("{{date}}", localizedParts.date)
          .replace("{{time}}", localizedParts.time)
      : isDateFormatPreset(preset)
        ? DATE_FORMATS[preset]
        : preset);

  // date-fns' pt-BR spells "EEE" out in full ("domingo"): its short day is "EEEEEE" ("dom").
  const pattern =
    dateFnsLocale.code === "pt-BR"
      ? localePattern.replace(/(?<!E)EEE(?!E)/g, "EEEEEE")
      : localePattern;

  const tz = timezone?.trim() || null;

  if (tz) {
    try {
      return format(new TZDate(d, tz), pattern, { locale: dateFnsLocale });
    } catch {
      // Invalid timezone string — fall back to UTC
      return format(new TZDate(d, DEFAULT_TIMEZONE), pattern, { locale: dateFnsLocale });
    }
  }

  // No timezone provided — use local format (server or browser TZ)
  return format(d, pattern, { locale: dateFnsLocale });
}

/**
 * Dates spelled the way each language does, which no pattern gives:
 * "27. August 2026", "27 de agosto de 2026", "27 août 2026".
 */
const WRITTEN_DATE_STYLES = {
  day: { day: "numeric", month: "long", year: "numeric" },
  shortDay: { day: "numeric", month: "short" },
  dateTime: { day: "numeric", month: "long", year: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** A date as its language writes it, on the store's clock. A date-only text is read in UTC. */
export function formatWrittenDate(
  date: Date | string,
  timezone: string | undefined,
  style: keyof typeof WRITTEN_DATE_STYLES,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    ...WRITTEN_DATE_STYLES[style],
    ...(style === "dateTime" ? clockTimeOptions(locale) : {}),
    timeZone: timezone,
  }).format(new Date(date));
}

/**
 * Format a date range for reservation tables.
 *
 * Same-day:  "5 janv. • 14:00 - 18:00"
 * Multi-day: "5 janv. 14:00 → 7 janv. 18:00"
 *
 * Compact mode (for table views):
 * Same-day:  "5 janv."
 * Multi-day: "5 janv. → 7 janv."
 */
export function formatStoreDateRange(
  startDate: Date | string,
  endDate: Date | string,
  timezone: string | undefined | null,
  locale: string,
  options?: { compact?: boolean },
): string {
  const startShort = formatStoreDate(startDate, timezone, "SHORTEST_DATE", locale);
  const endShort = formatStoreDate(endDate, timezone, "SHORTEST_DATE", locale);

  if (options?.compact) {
    if (startShort === endShort) return startShort;
    return `${startShort} → ${endShort}`;
  }

  if (startShort === endShort) {
    const startTime = formatStoreDate(startDate, timezone, "TIME_ONLY", locale);
    const endTime = formatStoreDate(endDate, timezone, "TIME_ONLY", locale);
    return `${startShort} • ${startTime} - ${endTime}`;
  }

  return `${formatStoreDate(startDate, timezone, "RANGE_ELEMENT", locale)} → ${formatStoreDate(endDate, timezone, "RANGE_ELEMENT", locale)}`;
}

/**
 * Format time only in store timezone.
 */
export function formatStoreTime(
  date: Date | string,
  timezone: string | undefined | null,
  locale: string,
): string {
  return formatStoreDate(date, timezone, "TIME_ONLY", locale);
}

interface FormatRentalPeriodOptions {
  timezone: string | undefined | null;
  locale: string;
  /** `short` for chips ("3–5 mars"), `long` adds the pickup and return times. */
  style?: "short" | "long";
  /** Clock used to decide whether the year is worth showing. */
  now?: Date;
}

/**
 * One period label for chips, summaries and cart lines, in the store's
 * timezone.
 *
 * Same day:     "5 janv. · 09:00–18:00"
 * Same month:   "3–5 mars"                 (long: "3 mars 09:00 → 5 mars 18:00")
 * Other month:  "28 févr. – 2 mars"
 * The year only appears when the period leaves the current year.
 */
export function formatRentalPeriod(
  startDate: Date | string,
  endDate: Date | string,
  { timezone, locale, style = "short", now = new Date() }: FormatRentalPeriodOptions,
): string {
  const start = typeof startDate === "string" ? new Date(startDate) : startDate;
  const end = typeof endDate === "string" ? new Date(endDate) : endDate;
  const part = (date: Date, pattern: string) => formatStoreDate(date, timezone, pattern, locale);

  const currentYear = part(now, "yyyy");
  const showYear = part(start, "yyyy") !== currentYear || part(end, "yyyy") !== currentYear;
  const monthFirst = isMonthFirst(locale);
  const dayPattern = monthFirst
    ? showYear
      ? "MMM d, yyyy"
      : "MMM d"
    : showYear
      ? "d MMM yyyy"
      : "d MMM";

  const startTime = formatStoreDate(start, timezone, "TIME_ONLY", locale);
  const endTime = formatStoreDate(end, timezone, "TIME_ONLY", locale);

  if (style === "long") {
    return `${part(start, dayPattern)} ${startTime} → ${part(end, dayPattern)} ${endTime}`;
  }

  const sameDay = part(start, "yyyy-MM-dd") === part(end, "yyyy-MM-dd");
  if (sameDay) {
    return `${part(start, dayPattern)} · ${startTime}–${endTime}`;
  }

  const sameMonth = part(start, "yyyy-MM") === part(end, "yyyy-MM");
  if (sameMonth) {
    return monthFirst
      ? `${part(start, "MMM d")}–${part(end, showYear ? "d, yyyy" : "d")}`
      : `${part(start, "d")}–${part(end, dayPattern)}`;
  }

  return `${part(start, dayPattern)} – ${part(end, dayPattern)}`;
}
