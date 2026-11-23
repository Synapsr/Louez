import { addDays, startOfDay } from "date-fns";
import { fromZonedTime, toZonedTime } from "date-fns-tz";

import { resolveTimezone } from "./sales-window";

/**
 * The store's today, read on its own clock (UTC without a valid time zone, as
 * the dashboard home reads it): from its midnight, included, to the next one,
 * excluded.
 */
export function storeTodayBounds(now: Date, timezone: string | null | undefined) {
  const zone = resolveTimezone(timezone);
  const localToday = startOfDay(toZonedTime(now, zone));
  return {
    start: fromZonedTime(localToday, zone),
    end: fromZonedTime(addDays(localToday, 1), zone),
  };
}

/**
 * The list's "today" holds a reservation when one of these falls today: it
 * leaves or comes back today, or it was handed over or returned today, so a
 * row stays once its operation is recorded (a late pickup, an early return).
 */
export const TODAY_OPERATION_DATES = ["startDate", "endDate", "pickedUpAt", "returnedAt"] as const;

type TodayOperationDates = Record<(typeof TODAY_OPERATION_DATES)[number], Date | null>;

/** Whether the list's "today" holds this reservation; the SQL filter reads the same dates. */
export function isTodayOperation(
  dates: TodayOperationDates,
  bounds: { start: Date; end: Date },
): boolean {
  return TODAY_OPERATION_DATES.some((key) => {
    const date = dates[key];
    return date !== null && date >= bounds.start && date < bounds.end;
  });
}
