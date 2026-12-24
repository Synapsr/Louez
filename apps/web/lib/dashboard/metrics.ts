import { and, count, eq, sql } from "drizzle-orm";

import {
  customers,
  db,
  excludeTestCustomers,
  excludeTestReservations,
  reservations,
} from "@louez/db";
import { addStoreDays } from "@louez/utils";

import { getReceiptsByBucket, type SalesStore } from "@louez/api/services/sales-analytics";
import { roundSalesAmount } from "@louez/api/services/sales-window";
import { getStoreMetrics, type StoreMetrics } from "@louez/api/services/store-metrics";

import { bucketIndexSql, runningTotal } from "./util.bucket-sql";
import { getStoreDayOffset, type StoreDay } from "./util.store-day";

/**
 * The home's figures: those of `getStoreMetrics` (packages/api), which
 * `get_dashboard_stats` gives agents too, and the month's curves it draws.
 */
export type HomeMetrics = StoreMetrics & { monthSeries: MonthSeries };

/**
 * The month to date as running totals, one point per day of the store's
 * calendar from the 1st to today. Each last point is the figure the home
 * shows: `revenue` ends on monthlyRevenue, `reservations` on
 * reservationsThisMonth, `customers` on newCustomersThisMonth.
 */
export interface MonthSeries {
  revenue: number[];
  reservations: number[];
  customers: number[];
}

/**
 * Store state based on metrics
 */
export type StoreState =
  | "virgin" // No products and no history
  | "building" // Has products, no customers
  | "starting" // Has customers, few reservations
  | "active" // Regular activity
  | "established"; // High volume

/** Midnight of each day of the store's month, from the 1st to today. */
const monthDayStarts = (day: StoreDay): Date[] =>
  Array.from({ length: -getStoreDayOffset(day, day.monthStart) + 1 }, (_, index) =>
    addStoreDays(day.monthStart, index, day.timezone),
  );

/**
 * Rows created since the 1st, counted per day of the month in one grouped
 * query: the same filter as the home's figure, so the series ends on it.
 */
async function countCreatedPerDay(
  table: typeof reservations | typeof customers,
  filter: ReturnType<typeof and>,
  dayStarts: Date[],
): Promise<number[]> {
  const since = and(filter, sql`${table.createdAt} >= ${dayStarts[0]}`);
  // On the 1st the whole month is today: one count, no grouping.
  if (dayStarts.length === 1) {
    const [row] = await db.select({ count: count() }).from(table).where(since);
    return [Number(row?.count ?? 0)];
  }
  const index = bucketIndexSql(table.createdAt, dayStarts);
  const rows = await db.select({ index, count: count() }).from(table).where(since).groupBy(index);
  return runningTotal(
    dayStarts.length,
    rows.map((row) => ({ index: row.index, amount: row.count })),
  );
}

/**
 * The month's three running totals (MonthSeries): one grouped query per
 * figure, each counting exactly what its figure counts.
 */
async function getMonthSeries(store: SalesStore, day: StoreDay): Promise<MonthSeries> {
  const dayStarts = monthDayStarts(day);
  const [receipts, reservationCounts, customerCounts] = await Promise.all([
    // Each day runs to the next midnight, today up to now: the same span as
    // monthlyRevenue (monthStart to now).
    getReceiptsByBucket(
      store,
      dayStarts.map((start, index) => ({ start, end: dayStarts[index + 1] ?? day.now })),
    ),
    countCreatedPerDay(
      reservations,
      and(eq(reservations.storeId, store.id), excludeTestReservations()),
      dayStarts,
    ),
    countCreatedPerDay(
      customers,
      and(eq(customers.storeId, store.id), excludeTestCustomers()),
      dayStarts,
    ),
  ]);
  return {
    // Rounded to the cent so the running sum lands on the figure's total.
    revenue: runningTotal(
      dayStarts.length,
      receipts.map((bucket, index) => ({ index, amount: bucket.revenue })),
    ).map(roundSalesAmount),
    reservations: reservationCounts,
    customers: customerCounts,
  };
}

/**
 * Determine the store state based on metrics. A store that has taken
 * reservations is never "virgin" again, even with every product archived:
 * it must not fall back into the first-day guidance.
 */
export function determineStoreState(metrics: StoreMetrics): StoreState {
  const { activeProductCount, customerCount, completedReservations, totalReservations } = metrics;

  if (activeProductCount === 0 && totalReservations === 0) {
    return "virgin";
  }

  if (customerCount === 0) {
    return "building";
  }

  if (completedReservations < 5) {
    return "starting";
  }

  if (completedReservations < 50) {
    return "active";
  }

  return "established";
}

/** The home's figures, on the store's own calendar. */
export async function getHomeMetrics(store: SalesStore, day: StoreDay): Promise<HomeMetrics> {
  const [metrics, monthSeries] = await Promise.all([
    getStoreMetrics(store, { timezone: day.timezone, now: day.now }),
    getMonthSeries(store, day),
  ]);
  return { ...metrics, monthSeries };
}
