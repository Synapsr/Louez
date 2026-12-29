import { format, startOfDay, addDays, setHours, setMinutes } from "date-fns";
import type {
  BusinessHours,
  ClosurePeriod,
  DaySchedule,
  SeasonalBusinessHours,
} from "@louez/types";

import {
  getClosureWindowsOnDay,
  isClosedAllDay,
  isInClosurePeriod,
  isLegacyTimedClosure,
  subtractClosures,
} from "./closure-periods";
import { pickedDayOf, storeDayOf, storeInstantAt, storeWeekday } from "./pricing/store-days";
import { toStoreDate, toStoreTime } from "./util.store-instant";

/**
 * Normalizes a DaySchedule from either legacy or current format,
 * and ensures ranges are sorted chronologically by openTime.
 *
 * Legacy format (single range):
 *   { isOpen: true, openTime: "09:00", closeTime: "18:00" }
 *
 * Current format (multiple ranges):
 *   { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "12:00" }, { openTime: "14:00", closeTime: "18:00" }] }
 *
 * This ensures backward compatibility with stores that still have
 * the old format stored in their JSON settings column.
 */
export function normalizeDaySchedule(schedule: Record<string, unknown>): DaySchedule {
  if ("ranges" in schedule && Array.isArray(schedule.ranges)) {
    const typed = schedule as unknown as DaySchedule;
    return {
      ...typed,
      ranges: [...typed.ranges].sort((a, b) => a.openTime.localeCompare(b.openTime)),
    };
  }

  // Legacy format: single openTime/closeTime at the top level
  return {
    isOpen: Boolean(schedule.isOpen),
    ranges: [
      {
        openTime: (schedule.openTime as string) ?? "09:00",
        closeTime: (schedule.closeTime as string) ?? "18:00",
      },
    ],
  };
}

/**
 * Format a Date to a local `YYYY-MM-DD` key in the store timezone.
 */
function toScheduleDateKey(date: Date, timezone?: string): string {
  return timezone ? toStoreDate(date, timezone) : format(date, "yyyy-MM-dd");
}

/**
 * Find the seasonal schedule whose inclusive `[startDate, endDate]` covers `date`.
 * Returns `null` when no seasonal schedule matches.
 */
export function findActiveSeasonalSchedule(
  businessHours: BusinessHours | undefined,
  date: Date,
  timezone?: string,
): SeasonalBusinessHours | null {
  const seasonalSchedules = businessHours?.seasonalSchedules;
  if (!seasonalSchedules || seasonalSchedules.length === 0) {
    return null;
  }

  const dateKey = toScheduleDateKey(date, timezone);
  for (const season of seasonalSchedules) {
    if (!season.startDate || !season.endDate) continue;
    if (dateKey >= season.startDate && dateKey <= season.endDate) {
      return season;
    }
  }

  return null;
}

/**
 * Resolve the effective weekly schedule for `date`, honoring any active
 * seasonal override and falling back to the default weekly schedule.
 */
export function resolveScheduleForDate(
  businessHours: BusinessHours,
  date: Date,
  timezone?: string,
): BusinessHours["schedule"] {
  return (
    findActiveSeasonalSchedule(businessHours, date, timezone)?.schedule ?? businessHours.schedule
  );
}

/**
 * Get the normalized schedule for a specific day.
 * Handles seasonal overrides and both legacy (single openTime/closeTime) and current (ranges[]) formats.
 */
export function getDaySchedule(
  date: Date,
  businessHours: BusinessHours,
  timezone?: string,
): DaySchedule {
  const dayOfWeek = (timezone ? storeWeekday(storeDayOf(date, timezone)) : date.getDay()) as DayKey;
  const effectiveSchedule = resolveScheduleForDate(businessHours, date, timezone);
  return normalizeDaySchedule(effectiveSchedule[dayOfWeek] as unknown as Record<string, unknown>);
}

/**
 * Check if a specific date/time is within business hours.
 * Supports multiple time ranges per day.
 */
export function isWithinBusinessHours(
  date: Date,
  businessHours: BusinessHours | undefined,
  timezone?: string,
): { valid: boolean; reason?: string; closurePeriod?: ClosurePeriod } {
  if (!businessHours?.enabled) {
    return { valid: true };
  }

  const closurePeriod = isInClosurePeriod(date, businessHours.closurePeriods, timezone);
  if (closurePeriod) {
    return { valid: false, reason: "closure_period", closurePeriod };
  }

  const daySchedule = getDaySchedule(date, businessHours, timezone);

  if (!daySchedule.isOpen) {
    return { valid: false, reason: "day_closed" };
  }

  const time = timezone ? toStoreTime(date, timezone) : format(date, "HH:mm");

  const inRange = daySchedule.ranges.some(
    (range) => time >= range.openTime && time <= range.closeTime,
  );

  if (!inRange) {
    return { valid: false, reason: "outside_hours" };
  }

  return { valid: true };
}

/**
 * A calendar day as the date pickers hand it over (its own date, at any
 * time): its `YYYY-MM-DD` key and noon of that day on the store's clock, so
 * a visitor in another time zone still gets the store's day.
 */
function toStoreCalendarDay(date: Date, timezone?: string): { key: string; storeNoon: Date } {
  return { key: format(date, "yyyy-MM-dd"), storeNoon: buildStoreDate(date, "12:00", timezone) };
}

/**
 * Check if an entire date is available: the day is open and its closures
 * leave some of its opening hours.
 */
export function isDateAvailable(
  date: Date,
  businessHours: BusinessHours | undefined,
  timezone?: string,
): { available: boolean; reason?: string; closurePeriod?: ClosurePeriod } {
  if (!businessHours?.enabled) {
    return { available: true };
  }

  const { key, storeNoon } = toStoreCalendarDay(date, timezone);
  const closed = () => ({
    available: false,
    reason: "closure_period",
    closurePeriod:
      isInClosurePeriod(storeNoon, businessHours.closurePeriods, timezone) ?? undefined,
  });

  // A closure saved with hours before the modes existed never closed a whole
  // date in prod (only its slots): it is left out of the date-level checks.
  const dayClosures = businessHours.closurePeriods?.filter(
    (period) => !isLegacyTimedClosure(period),
  );

  if (isClosedAllDay(key, dayClosures)) return closed();

  const daySchedule = getDaySchedule(storeNoon, businessHours, timezone);
  if (!daySchedule.isOpen) {
    return { available: false, reason: "day_closed" };
  }

  if (subtractClosures(daySchedule.ranges, key, dayClosures).length === 0) {
    // Noon may fall outside the opening hours (a morning-only day): name a
    // closure that took those hours, a named one first, not whatever runs at
    // noon.
    const takers = (dayClosures ?? []).filter((period) =>
      getClosureWindowsOnDay(key, [period]).some((window) =>
        daySchedule.ranges.some(
          (range) => window.from < range.closeTime && window.to > range.openTime,
        ),
      ),
    );
    const closurePeriod = takers.find((period) => period.name?.trim()) ?? takers[0];
    return closurePeriod ? { available: false, reason: "closure_period", closurePeriod } : closed();
  }

  return { available: true };
}

/**
 * Get available time slots for a specific date.
 * Merges slots from all time ranges for that day.
 */
export function getAvailableTimeSlots(
  date: Date,
  businessHours: BusinessHours | undefined,
  intervalMinutes: number = 30,
  timezone?: string,
): string[] {
  const defaultSlots = generateTimeSlots("07:00", "21:00", intervalMinutes);

  if (!businessHours?.enabled) {
    return defaultSlots;
  }

  const dateCheck = isDateAvailable(date, businessHours, timezone);
  if (!dateCheck.available) {
    return [];
  }

  const daySchedule = getDaySchedule(
    toStoreCalendarDay(date, timezone).storeNoon,
    businessHours,
    timezone,
  );

  // Ranges are sorted by normalizeDaySchedule(), so concatenation preserves order.
  const allSlots: string[] = [];
  for (const range of daySchedule.ranges) {
    allSlots.push(...generateTimeSlots(range.openTime, range.closeTime, intervalMinutes));
  }

  return allSlots.filter((slot) => {
    const slotDate = buildStoreDate(date, slot, timezone);
    return !isInClosurePeriod(slotDate, businessHours.closurePeriods, timezone);
  });
}

/**
 * Generate time slots between two times at a given interval.
 */
export function generateTimeSlots(
  startTime: string,
  endTime: string,
  intervalMinutes: number = 30,
): string[] {
  const slots: string[] = [];
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);

  let currentHour = startHour;
  let currentMinute = startMinute;

  while (currentHour < endHour || (currentHour === endHour && currentMinute <= endMinute)) {
    const time = `${currentHour.toString().padStart(2, "0")}:${currentMinute.toString().padStart(2, "0")}`;
    slots.push(time);

    currentMinute += intervalMinutes;
    if (currentMinute >= 60) {
      currentHour += Math.floor(currentMinute / 60);
      currentMinute = currentMinute % 60;
    }
  }

  return slots;
}

/**
 * Validate that a rental period (pickup + return) is within business hours.
 */
export function validateRentalPeriod(
  startDate: Date,
  endDate: Date,
  businessHours: BusinessHours | undefined,
  timezone?: string,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!businessHours?.enabled) {
    return { valid: true, errors: [] };
  }

  const startCheck = isWithinBusinessHours(startDate, businessHours, timezone);
  if (!startCheck.valid) {
    errors.push(`pickup_${startCheck.reason}`);
  }

  const endCheck = isWithinBusinessHours(endDate, businessHours, timezone);
  if (!endCheck.valid) {
    errors.push(`return_${endCheck.reason}`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Get the next available date starting from a given date.
 */
export function getNextAvailableDate(
  fromDate: Date,
  businessHours: BusinessHours | undefined,
  maxDaysToSearch: number = 365,
  timezone?: string,
): Date | null {
  if (!businessHours?.enabled) {
    return fromDate;
  }

  let currentDate = startOfDay(fromDate);

  for (let i = 0; i < maxDaysToSearch; i++) {
    const check = isDateAvailable(currentDate, businessHours, timezone);
    if (check.available) {
      return currentDate;
    }
    currentDate = addDays(currentDate, 1);
  }

  return null;
}

/**
 * Format a day schedule for display (e.g. "09:00 - 12:00, 14:00 - 18:00").
 */
export function formatDaySchedule(schedule: DaySchedule): string {
  if (!schedule.isOpen) {
    return "closed";
  }
  return schedule.ranges.map((r) => `${r.openTime} - ${r.closeTime}`).join(", ");
}

/**
 * The closure periods not over on `today`, the store's day (YYYY-MM-DD),
 * sorted by start date.
 */
export function getUpcomingClosures(
  closurePeriods: ClosurePeriod[],
  today: string,
): ClosurePeriod[] {
  return closurePeriods
    .filter((period) => period.endDate.slice(0, 10) >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/**
 * The calendar day an instant falls on at the store, as the date pickers and
 * the calendars hold a day: its own date, at the runtime's midnight. Without a
 * time zone, the runtime's day. `buildStoreDate` goes the other way.
 */
export function toCalendarDay(instant: Date, timezone: string | undefined): Date {
  if (!timezone) return startOfDay(instant);
  const [year, month, day] = toStoreDate(instant, timezone).split("-").map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Build a UTC Date from a date and time string, interpreted in the store's timezone.
 * When the user selects "09:00" for a Paris store, this creates 09:00 Paris time (= 08:00 UTC).
 */
export function buildStoreDate(date: Date, time: string, timezone?: string): Date {
  const [hours, minutes] = time.split(":").map(Number);
  if (!timezone) return setMinutes(setHours(date, hours), minutes);
  return storeInstantAt(pickedDayOf(date), (hours * 60 + minutes) * 60_000, timezone);
}

/**
 * Day keys in order starting from Monday (European convention).
 * 1 = Monday, 2 = Tuesday, ..., 6 = Saturday, 0 = Sunday
 */
export const DAY_KEYS = [1, 2, 3, 4, 5, 6, 0] as const;

/** Day names by schedule key: `WEEK_DAYS[0]` is Sunday, as `BusinessHours.schedule` counts. */
export const WEEK_DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
export type DayKey = (typeof DAY_KEYS)[number];
