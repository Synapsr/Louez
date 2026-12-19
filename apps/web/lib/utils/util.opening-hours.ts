import { formatInTimeZone } from "date-fns-tz";

import type {
  BusinessHours,
  ClosurePeriod,
  ClosureTimeMode,
  DaySchedule,
  TimeRange,
} from "@louez/types";
import {
  findActiveSeasonalSchedule,
  getClosureTimeMode,
  isLegacyTimedClosure,
  normalizeDaySchedule,
  resolveScheduleForDate,
} from "@louez/utils";

import { formatStoreDate } from "@/lib/utils/store-date";
import { formatStoreClockTime } from "@/lib/utils/util.store-status";

/** Monday first, the way an opening-hours table reads in Europe. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
type DayIndex = (typeof WEEK_ORDER)[number];

const SCHEMA_DAYS: Record<DayIndex, string> = {
  0: "Sunday",
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
};

export interface OpeningHoursRow {
  /** "lundi" or "lundi – vendredi" when consecutive days share the same hours. */
  days: string;
  /** Formatted ranges, one entry per range; empty when closed. */
  ranges: string[];
  isOpen: boolean;
}

export interface OpeningHoursSpecification {
  "@type": "OpeningHoursSpecification";
  dayOfWeek: string[];
  opens: string;
  closes: string;
}

export interface UpcomingClosure {
  id: string;
  name: string;
  /** `YYYY-MM-DD`, included. */
  startDate: string;
  /** `YYYY-MM-DD`, included. */
  endDate: string;
  /** `null`: whole days. Otherwise the closure's hours, read as the mode says. */
  hours: { mode: ClosureTimeMode; startTime: string; endTime: string } | null;
}

export interface OpeningHoursTab {
  id: string;
  /** `null` for the standard/default schedule tab (localized by the UI). */
  name: string | null;
  /** Formatted inclusive date range for seasonal tabs, `null` for default. */
  dateRangeLabel: string | null;
  isCurrent: boolean;
  rows: OpeningHoursRow[];
}

export interface OpeningHoursTabSet {
  defaultTabId: string;
  tabs: OpeningHoursTab[];
}

/** A day's hours as `ranges`, including days still stored in the legacy single-range format. */
const readScheduleDay = (schedule: BusinessHours["schedule"], day: DayIndex): DaySchedule =>
  normalizeDaySchedule(schedule[day] as unknown as Record<string, unknown>);

const scheduleKey = (schedule: DaySchedule): string =>
  schedule.isOpen
    ? schedule.ranges.map((range) => `${range.openTime}-${range.closeTime}`).join(",")
    : "closed";

const weekdayName = (day: DayIndex, locale: string): string =>
  // 2024-01-07 is a Sunday; adding the index lands on the wanted weekday.
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, 7 + day)),
  );

const formatRange = (range: TimeRange, locale: string): string =>
  `${formatStoreClockTime(range.openTime, locale)} – ${formatStoreClockTime(range.closeTime, locale)}`;

/** Build Monday-first grouped rows for a single weekly schedule. */
export const buildScheduleOpeningHoursRows = (
  weeklySchedule: BusinessHours["schedule"],
  locale: string,
): OpeningHoursRow[] => {
  const groups: { from: DayIndex; to: DayIndex; schedule: DaySchedule }[] = [];
  for (const day of WEEK_ORDER) {
    const schedule = readScheduleDay(weeklySchedule, day);
    const last = groups[groups.length - 1];
    if (last && scheduleKey(last.schedule) === scheduleKey(schedule)) {
      last.to = day;
    } else {
      groups.push({ from: day, to: day, schedule });
    }
  }

  return groups.map(({ from, to, schedule }) => ({
    days:
      from === to
        ? weekdayName(from, locale)
        : `${weekdayName(from, locale)} – ${weekdayName(to, locale)}`,
    ranges: schedule.isOpen ? schedule.ranges.map((range) => formatRange(range, locale)) : [],
    isOpen: schedule.isOpen,
  }));
};

/**
 * Opening hours as table rows, Monday to Sunday, consecutive days with the
 * same hours folded into one row ("lundi – vendredi"). Empty when hours are
 * not configured.
 */
export const buildOpeningHoursRows = (
  businessHours: BusinessHours | undefined,
  locale: string,
): OpeningHoursRow[] => {
  if (!businessHours?.enabled) return [];
  return buildScheduleOpeningHoursRows(businessHours.schedule, locale);
};

/**
 * Build seasonal opening-hours tabs when the store configures seasonal schedules.
 * Returns `null` when no seasonal schedules exist so single-schedule stores keep
 * their simple table unchanged.
 */
export const buildOpeningHoursTabs = (
  businessHours: BusinessHours | undefined,
  locale: string,
  timezone?: string,
  now: Date = new Date(),
): OpeningHoursTabSet | null => {
  if (!businessHours?.enabled) return null;
  const seasonal = businessHours.seasonalSchedules ?? [];
  if (seasonal.length === 0) return null;

  const activeSeason = findActiveSeasonalSchedule(businessHours, now, timezone);
  const sortedSeasons = [...seasonal].sort((a, b) => a.startDate.localeCompare(b.startDate));

  const seasonTabs: OpeningHoursTab[] = sortedSeasons.map((season) => {
    const startLabel = formatStoreDate(
      new Date(`${season.startDate}T12:00:00Z`),
      timezone,
      "d MMM",
      locale,
    );
    const endLabel = formatStoreDate(
      new Date(`${season.endDate}T12:00:00Z`),
      timezone,
      "d MMM",
      locale,
    );
    return {
      id: season.id,
      name: season.name,
      dateRangeLabel:
        season.startDate === season.endDate ? startLabel : `${startLabel} – ${endLabel}`,
      isCurrent: activeSeason?.id === season.id,
      rows: buildScheduleOpeningHoursRows(season.schedule, locale),
    };
  });

  const defaultTab: OpeningHoursTab = {
    id: "default",
    name: null,
    dateRangeLabel: null,
    isCurrent: activeSeason === null,
    rows: buildScheduleOpeningHoursRows(businessHours.schedule, locale),
  };

  return {
    defaultTabId: activeSeason?.id ?? "default",
    tabs: [defaultTab, ...seasonTabs],
  };
};

/** schema.org `openingHoursSpecification` entries, one per (days, range). */
export const buildOpeningHoursSpecification = (
  businessHours: BusinessHours | undefined,
  timezone?: string,
  now: Date = new Date(),
): OpeningHoursSpecification[] => {
  if (!businessHours?.enabled) return [];

  const activeSchedule = resolveScheduleForDate(businessHours, now, timezone);
  const byRange = new Map<string, { days: string[]; range: TimeRange }>();
  for (const day of WEEK_ORDER) {
    const schedule = readScheduleDay(activeSchedule, day);
    if (!schedule.isOpen) continue;
    for (const range of schedule.ranges) {
      const key = `${range.openTime}-${range.closeTime}`;
      const entry = byRange.get(key) ?? { days: [], range };
      entry.days.push(SCHEMA_DAYS[day]);
      byRange.set(key, entry);
    }
  }

  return [...byRange.values()].map(({ days, range }) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: days,
    opens: range.openTime,
    closes: range.closeTime,
  }));
};

/** Closure periods that are not over yet on the store's calendar, soonest first. */
export const getUpcomingClosures = (
  closurePeriods: ClosurePeriod[] | undefined,
  now: Date = new Date(),
  timezone?: string,
): UpcomingClosure[] => {
  const today = formatInTimeZone(now, timezone ?? "UTC", "yyyy-MM-dd");
  return (closurePeriods ?? [])
    .filter((period) => period.endDate.slice(0, 10) >= today)
    .sort((left, right) => left.startDate.localeCompare(right.startDate))
    .map((period) => {
      const mode = getClosureTimeMode(period);
      return {
        id: period.id,
        name: period.name,
        startDate: period.startDate.slice(0, 10),
        endDate: period.endDate.slice(0, 10),
        // A closure saved with hours before the modes existed shows its dates
        // alone, as prod's storefront did.
        hours:
          mode && period.startTime && period.endTime && !isLegacyTimedClosure(period)
            ? { mode, startTime: period.startTime, endTime: period.endTime }
            : null,
      };
    });
};

/**
 * A closure's dates and hours as one line, without the words the UI adds for
 * a daily closure: "24 déc. – 26 déc.", "20 déc. 21:00 – 15 janv. 07:00".
 * `daily` carries the formatted hours of a closure that repeats each day.
 */
export const formatClosurePeriod = (
  closure: UpcomingClosure,
  locale: string,
): { dates: string; daily: { start: string; end: string } | null } => {
  // Noon UTC stays on the same calendar day in every time zone.
  const day = (key: string) =>
    formatStoreDate(new Date(`${key}T12:00:00Z`), "UTC", "d MMM", locale);
  const time = (value: string) => formatStoreClockTime(value, locale);
  const { hours } = closure;

  if (hours?.mode === "continuous") {
    return {
      dates: `${day(closure.startDate)} ${time(hours.startTime)} – ${day(closure.endDate)} ${time(hours.endTime)}`,
      daily: null,
    };
  }

  const dates =
    closure.startDate === closure.endDate
      ? day(closure.startDate)
      : `${day(closure.startDate)} – ${day(closure.endDate)}`;
  return {
    dates,
    daily: hours ? { start: time(hours.startTime), end: time(hours.endTime) } : null,
  };
};
