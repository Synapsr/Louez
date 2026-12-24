import { storeDayKey, storeDayOf, storeDayStart } from "@louez/utils";

/** How long page views and storefront events are kept: older traffic is read from the daily rollups. */
export const RAW_TRAFFIC_RETENTION_DAYS = 90;

/**
 * The key of a store's day in the daily rollups: midnight UTC of the calendar
 * day, whatever the zone the store had when the day was rolled up.
 */
export const trafficDayKey = (day: number): Date => new Date(`${storeDayKey(day)}T00:00:00Z`);

/** The key of the day `date` falls on at the store. */
export const toTrafficDay = (date: Date, timezone: string): Date =>
  trafficDayKey(storeDayOf(date, timezone));

export interface TrafficRollup {
  /** The day's key. */
  date: Date;
  /** When the day was last rolled up. */
  updatedAt: Date;
}

/** Whether a rollup counted `day` whole: it ran once the day was over at the store. */
export const isDayRolledUp = (
  day: number,
  timezone: string,
  rollups: readonly TrafficRollup[],
): boolean => {
  const key = trafficDayKey(day).getTime();
  const rollup = rollups.find(({ date }) => date.getTime() === key);
  return rollup !== undefined && rollup.updatedAt >= storeDayStart(day + 1, timezone);
};

/**
 * The store's past days left to roll up, oldest first: all of them from the
 * first one not counted whole. A missed run is thus made up by the next, and a
 * day a change of time zone made longer is counted again. It goes back as far as
 * the raw traffic is whole: the cleanup may have begun the oldest day kept.
 */
export const getDaysToRollUp = ({
  now,
  timezone,
  openedAt,
  rollups,
}: {
  now: Date;
  timezone: string;
  /** The store's creation: it had no visit before. */
  openedAt: Date;
  rollups: readonly TrafficRollup[];
}): number[] => {
  const today = storeDayOf(now, timezone);
  const oldest = Math.max(storeDayOf(openedAt, timezone), today - (RAW_TRAFFIC_RETENTION_DAYS - 2));
  const past = Array.from({ length: Math.max(0, today - oldest) }, (_, index) => oldest + index);
  const firstLeft = past.findIndex((day) => !isDayRolledUp(day, timezone, rollups));
  return firstLeft === -1 ? [] : past.slice(firstLeft);
};
