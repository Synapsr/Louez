/**
 * Rental duration utilities in minutes.
 */

import type { StoreSettings } from "@louez/types";

/** The subset of store settings the duration limits read. */
export type RentalDurationSettings = Pick<StoreSettings, "minRentalMinutes" | "maxRentalMinutes">;

export function getMinRentalMinutes(
  settings: Partial<RentalDurationSettings> | null | undefined,
): number {
  if (!settings) return 60;
  if (settings.minRentalMinutes !== undefined && settings.minRentalMinutes !== null) {
    return settings.minRentalMinutes;
  }
  return 60;
}

export function getMaxRentalMinutes(
  settings: Partial<RentalDurationSettings> | null | undefined,
): number | null {
  if (!settings) return null;
  if (settings.maxRentalMinutes !== undefined) {
    return settings.maxRentalMinutes;
  }
  return null;
}

/**
 * Calculate the rental duration in hours between two dates.
 */
export function getRentalDurationHours(startDate: Date | string, endDate: Date | string): number {
  const start = typeof startDate === "string" ? new Date(startDate) : startDate;
  const end = typeof endDate === "string" ? new Date(endDate) : endDate;
  return (end.getTime() - start.getTime()) / (1000 * 60 * 60);
}

/** The unit a store rule's duration is told in: the store sets its rules in hours or days. */
export type RuleDurationUnit = "day" | "hour" | "minute";

/**
 * A duration in minutes in the largest unit it fills whole, days at most.
 * Examples: 30 -> 30 minutes, 120 -> 2 hours, 1440 -> 1 day, 10080 -> 7 days
 */
export function splitDurationMinutes(minutes: number): { count: number; unit: RuleDurationUnit } {
  const safeMinutes = Math.max(0, Math.ceil(minutes));

  if (safeMinutes >= 1440 && safeMinutes % 1440 === 0) {
    return { count: safeMinutes / 1440, unit: "day" };
  }

  if (safeMinutes >= 60 && safeMinutes % 60 === 0) {
    return { count: safeMinutes / 60, unit: "hour" };
  }

  return { count: safeMinutes, unit: "minute" };
}

/**
 * Format a duration in minutes as a compact string for logs, the phone
 * assistant and the API's warnings.
 * Examples: 30 -> "30 min", 120 -> "2h", 1440 -> "1d"
 */
export function formatDurationFromMinutes(minutes: number): string {
  const { count, unit } = splitDurationMinutes(minutes);
  if (unit === "day") return `${count}d`;
  if (unit === "hour") return `${count}h`;
  return `${count} min`;
}

interface DurationValidationResult {
  valid: boolean;
  actualMinutes: number;
  requiredMinutes: number;
}

/**
 * Validate that a rental period meets the minimum duration requirement.
 * Returns valid: true immediately when minHours <= 0 (no restriction).
 */
export function validateMinRentalDurationMinutes(
  startDate: Date | string,
  endDate: Date | string,
  minMinutes: number,
): DurationValidationResult {
  if (minMinutes <= 0) {
    return { valid: true, actualMinutes: 0, requiredMinutes: 0 };
  }

  const actualMinutes = getRentalDurationHours(startDate, endDate) * 60;
  return {
    valid: actualMinutes >= minMinutes,
    actualMinutes: Math.round(actualMinutes),
    requiredMinutes: minMinutes,
  };
}

/**
 * Validate that a rental period does not exceed the maximum duration.
 * Returns valid: true immediately when maxHours is null (no limit).
 */
export function validateMaxRentalDurationMinutes(
  startDate: Date | string,
  endDate: Date | string,
  maxMinutes: number | null,
): DurationValidationResult {
  if (maxMinutes === null) {
    return { valid: true, actualMinutes: 0, requiredMinutes: 0 };
  }

  const actualMinutes = getRentalDurationHours(startDate, endDate) * 60;
  return {
    valid: actualMinutes <= maxMinutes,
    actualMinutes: Math.round(actualMinutes),
    requiredMinutes: maxMinutes,
  };
}
