import { and, count, eq, gte, lt, notExists, sql, type SQLWrapper } from 'drizzle-orm';

import {
  customers,
  db,
  excludeTestCustomers,
  excludeTestReservations,
  payments,
  products,
  reservations,
} from '@louez/db';

import {
  getReceiptsByBucket,
  getReceiptTotals,
  type SalesStore,
} from '@louez/api/services/sales-analytics';
import { roundSalesAmount } from '@louez/api/services/sales-window';

import { addStoreDays, getStoreDayOffset, type StoreDay } from './util.store-day';

/**
 * Store metrics for adaptive dashboard
 */
export interface StoreMetrics {
  // Catalog
  productCount: number;
  activeProductCount: number;
  draftProductCount: number;

  // Customers
  customerCount: number;
  newCustomersThisMonth: number;

  // Reservations
  totalReservations: number;
  reservationsThisMonth: number;
  completedReservations: number;
  /** Requests waiting on the owner (online checkouts underway excluded). */
  pendingReservations: number;
  confirmedReservations: number;
  ongoingReservations: number;

  // Today's operations
  todaysDepartures: number;
  todaysReturns: number;

  // Left over from previous days: never handed over, or never brought back.
  overdueDepartures: number;
  overdueReturns: number;

  // Financial, month to date against the same stretch of the previous month
  monthlyRevenue: number;
  previousPeriodRevenue: number;

  /** The month's three figures, day by day: see MonthSeries. */
  monthSeries: MonthSeries;
}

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
  | 'virgin' // No products and no history
  | 'building' // Has products, no customers
  | 'starting' // Has customers, few reservations
  | 'active' // Regular activity
  | 'established'; // High volume

/**
 * A pending reservation that waits on the owner. One whose online payment is
 * underway is not: it confirms itself when paid, or lapses with the checkout.
 */
export const awaitsOwnerDecisionSql = () =>
  and(
    eq(reservations.status, 'pending'),
    notExists(
      db
        .select({ id: payments.id })
        .from(payments)
        .where(
          and(
            eq(payments.reservationId, reservations.id),
            eq(payments.method, 'stripe'),
            eq(payments.type, 'rental'),
            eq(payments.status, 'pending'),
          ),
        ),
    ),
  );

/**
 * Rental payments received, as the sales pages count them: completed rental
 * receipts in the store's current currency only (getReceiptTotals).
 */
async function getRentalRevenue(store: SalesStore, start: Date, end: Date): Promise<number> {
  return (await getReceiptTotals(store, { start, end })).revenue;
}

/** Midnight of each day of the store's month, from the 1st to today. */
const monthDayStarts = (day: StoreDay): Date[] =>
  Array.from({ length: -getStoreDayOffset(day, day.monthStart) + 1 }, (_, index) =>
    addStoreDays(day.monthStart, index, day.timezone),
  );

/**
 * Which day of the month a timestamp falls on, as an index into the month's
 * day starts: SQL that sorts the rows into days, so a single grouped query
 * counts the whole month. The last day stays open-ended, like the figure it
 * ends on. Only called with two days or more: a single day needs no sorting.
 */
const dayIndexSql = (column: SQLWrapper, dayStarts: Date[]) =>
  sql<number>`CASE ${sql.join(
    dayStarts.slice(1).map((start, index) => sql`WHEN ${column} < ${start} THEN ${index}`),
    sql` `,
  )} ELSE ${dayStarts.length - 1} END`;

/** Per-day amounts, read in any order, as a running total over the month's days. */
const runningTotal = (days: number, rows: Array<{ index: number; amount: number }>): number[] => {
  const perDay = new Array<number>(days).fill(0);
  for (const row of rows) {
    if (row.index >= 0 && row.index < days) perDay[row.index] += row.amount;
  }
  let total = 0;
  return perDay.map((amount) => (total += amount));
};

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
  const index = dayIndexSql(table.createdAt, dayStarts);
  const rows = await db.select({ index, count: count() }).from(table).where(since).groupBy(index);
  return runningTotal(
    dayStarts.length,
    rows.map((row) => ({ index: Number(row.index), amount: Number(row.count) })),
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
    return 'virgin';
  }

  if (customerCount === 0) {
    return 'building';
  }

  if (completedReservations < 5) {
    return 'starting';
  }

  if (completedReservations < 50) {
    return 'active';
  }

  return 'established';
}

/**
 * Get all metrics for a store, on the store's own calendar.
 */
export async function getStoreMetrics(store: SalesStore, day: StoreDay): Promise<StoreMetrics> {
  const storeId = store.id;
  const { todayStart, tomorrowStart, monthStart } = day;

  // Execute all queries in parallel for performance
  const [
    productStats,
    customerStats,
    reservationStats,
    todaysOperations,
    monthlyRevenue,
    previousPeriodRevenue,
    awaitingOwner,
    monthSeries,
  ] = await Promise.all([
    // Product counts
    db
      .select({
        total: count(),
        active: sql<number>`SUM(CASE WHEN ${products.status} = 'active' THEN 1 ELSE 0 END)`,
        draft: sql<number>`SUM(CASE WHEN ${products.status} = 'draft' THEN 1 ELSE 0 END)`,
      })
      .from(products)
      .where(eq(products.storeId, storeId)),

    // Customer counts
    db
      .select({
        total: count(),
        newThisMonth: sql<number>`SUM(CASE WHEN ${customers.createdAt} >= ${monthStart} THEN 1 ELSE 0 END)`,
      })
      .from(customers)
      // Test customers and test reservations are left out of the counters.
      .where(and(eq(customers.storeId, storeId), excludeTestCustomers())),

    // Reservation counts by status
    db
      .select({
        total: count(),
        thisMonth: sql<number>`SUM(CASE WHEN ${reservations.createdAt} >= ${monthStart} THEN 1 ELSE 0 END)`,
        completed: sql<number>`SUM(CASE WHEN ${reservations.status} = 'completed' THEN 1 ELSE 0 END)`,
        confirmed: sql<number>`SUM(CASE WHEN ${reservations.status} = 'confirmed' THEN 1 ELSE 0 END)`,
        ongoing: sql<number>`SUM(CASE WHEN ${reservations.status} = 'ongoing' THEN 1 ELSE 0 END)`,
        overdueDepartures: sql<number>`SUM(CASE WHEN ${reservations.status} = 'confirmed' AND ${reservations.startDate} < ${todayStart} THEN 1 ELSE 0 END)`,
        overdueReturns: sql<number>`SUM(CASE WHEN ${reservations.status} = 'ongoing' AND ${reservations.endDate} < ${todayStart} THEN 1 ELSE 0 END)`,
      })
      .from(reservations)
      .where(and(eq(reservations.storeId, storeId), excludeTestReservations())),

    // Today's operations
    Promise.all([
      db
        .select({ count: count() })
        .from(reservations)
        .where(
          and(
            eq(reservations.storeId, storeId),
            eq(reservations.status, 'confirmed'),
            excludeTestReservations(),
            gte(reservations.startDate, todayStart),
            lt(reservations.startDate, tomorrowStart),
          ),
        ),
      db
        .select({ count: count() })
        .from(reservations)
        .where(
          and(
            eq(reservations.storeId, storeId),
            eq(reservations.status, 'ongoing'),
            excludeTestReservations(),
            gte(reservations.endDate, todayStart),
            lt(reservations.endDate, tomorrowStart),
          ),
        ),
    ]),

    getRentalRevenue(store, monthStart, day.now),
    getRentalRevenue(store, day.previousMonthStart, day.previousMonthNow),
    db
      .select({ count: count() })
      .from(reservations)
      .where(
        and(eq(reservations.storeId, storeId), awaitsOwnerDecisionSql(), excludeTestReservations()),
      ),
    getMonthSeries(store, day),
  ]);

  return {
    // Catalog
    productCount: productStats[0]?.total || 0,
    activeProductCount: Number(productStats[0]?.active) || 0,
    draftProductCount: Number(productStats[0]?.draft) || 0,

    // Customers
    customerCount: customerStats[0]?.total || 0,
    newCustomersThisMonth: Number(customerStats[0]?.newThisMonth) || 0,

    // Reservations
    totalReservations: reservationStats[0]?.total || 0,
    reservationsThisMonth: Number(reservationStats[0]?.thisMonth) || 0,
    completedReservations: Number(reservationStats[0]?.completed) || 0,
    pendingReservations: awaitingOwner[0]?.count || 0,
    confirmedReservations: Number(reservationStats[0]?.confirmed) || 0,
    ongoingReservations: Number(reservationStats[0]?.ongoing) || 0,

    // Today's operations
    todaysDepartures: todaysOperations[0][0]?.count || 0,
    todaysReturns: todaysOperations[1][0]?.count || 0,

    overdueDepartures: Number(reservationStats[0]?.overdueDepartures) || 0,
    overdueReturns: Number(reservationStats[0]?.overdueReturns) || 0,

    // Financial
    monthlyRevenue,
    previousPeriodRevenue,
    monthSeries,
  };
}
