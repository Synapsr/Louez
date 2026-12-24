/**
 * Date and duration helpers for the storefront.
 *
 * The billed duration (`calculateDuration`, ceil semantics: any started
 * period is billed in full) and `PricingMode` come from the shared packages
 * so the client, the cart and the server round the same way.
 */

import { getMinStartDateTime, toCalendarDay } from "@louez/utils";

export type { PricingMode } from "@louez/types";
export { calculateDuration } from "@louez/utils";

/**
 * Check if two date ranges overlap
 * Returns true if there is any overlap
 */
export function dateRangesOverlap(
  range1Start: Date | string,
  range1End: Date | string,
  range2Start: Date | string,
  range2End: Date | string,
): boolean {
  const start1 = typeof range1Start === "string" ? new Date(range1Start) : range1Start;
  const end1 = typeof range1End === "string" ? new Date(range1End) : range1End;
  const start2 = typeof range2Start === "string" ? new Date(range2Start) : range2Start;
  const end2 = typeof range2End === "string" ? new Date(range2End) : range2End;

  // Ranges overlap if one starts before the other ends
  return start1 < end2 && start2 < end1;
}

/**
 * The first calendar day the advance notice leaves open, on the store's
 * clock: a visitor in another time zone still starts from the store's day.
 * Its hours are filtered apart, with `getMinStartDateTime`.
 */
export const getMinStartDate = (
  advanceNoticeMinutes: number,
  timezone: string | undefined,
): Date => toCalendarDay(getMinStartDateTime(advanceNoticeMinutes), timezone);

/**
 * Calculate detailed duration breakdown (days, hours, and minutes)
 */
export function getDetailedDuration(
  startDate: Date | string,
  endDate: Date | string,
): { days: number; hours: number; minutes: number; totalHours: number; totalMinutes: number } {
  const start = typeof startDate === "string" ? new Date(startDate) : startDate;
  const end = typeof endDate === "string" ? new Date(endDate) : endDate;

  const diffMs = end.getTime() - start.getTime();
  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const minutes = totalMinutes % 60;

  return { days, hours, minutes, totalHours, totalMinutes };
}

/**
 * Format detailed duration as localized string
 * Examples: "3 jours", "2 jours et 5h", "8h"
 */
export function formatDetailedDuration(
  startDate: Date | string,
  endDate: Date | string,
  translations: {
    day: string;
    days: string;
    and: string;
  },
): string {
  const { days, hours } = getDetailedDuration(startDate, endDate);

  if (days === 0) {
    return `${hours}h`;
  }

  const dayLabel = days === 1 ? translations.day : translations.days;

  if (hours === 0) {
    return `${days} ${dayLabel}`;
  }

  return `${days} ${dayLabel} ${translations.and} ${hours}h`;
}
