import { storeDayFrom, storeDayStart, toStoreDate } from "@louez/utils";

const UTC_TIMEZONE = "UTC";
const MAX_EXPORT_RANGE_DAYS = 365;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

function resolveTimezone(timezone: string | null | undefined): string {
  const candidate = timezone?.trim();
  if (!candidate) return UTC_TIMEZONE;

  try {
    new Intl.DateTimeFormat("en", { timeZone: candidate }).format();
    return candidate;
  } catch {
    return UTC_TIMEZONE;
  }
}

function dateOnlyToEpochDay(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`) / DAY_IN_MS;
}

export function isValidExportDateRange(startDate: string, endDate: string): boolean {
  return dateOnlyToEpochDay(endDate) >= dateOnlyToEpochDay(startDate);
}

export function isExportDateRangeWithinLimit(startDate: string, endDate: string): boolean {
  return dateOnlyToEpochDay(endDate) - dateOnlyToEpochDay(startDate) <= MAX_EXPORT_RANGE_DAYS;
}

export function resolveStoreExportDateRange(
  startDate: string,
  endDate: string,
  timezone: string | null | undefined,
): { startDate: Date; endDate: Date } {
  const resolvedTimezone = resolveTimezone(timezone);

  return {
    startDate: storeDayStart(storeDayFrom(startDate), resolvedTimezone),
    endDate: new Date(storeDayStart(storeDayFrom(endDate) + 1, resolvedTimezone).getTime() - 1),
  };
}

export const formatExportCalendarDate = (date: Date, timezone: string | null | undefined): string =>
  toStoreDate(date, resolveTimezone(timezone));
