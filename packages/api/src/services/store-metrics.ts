import { and, count, eq, gte, lt, notExists, sql } from "drizzle-orm";

import {
  customers,
  db,
  excludeTestCustomers,
  excludeTestReservations,
  payments,
  products,
  reservations,
} from "@louez/db";

import { getReceiptTotals, instantSql, type SalesStore } from "./sales-analytics";
import { getStoreCalendar, sameMomentLastMonth, type StoreCalendar } from "./sales-window";

/**
 * A pending reservation that waits on the owner. One whose online payment is
 * underway is not: it confirms itself when paid, or lapses with the checkout.
 */
export const awaitsOwnerDecisionSql = () =>
  and(
    eq(reservations.status, "pending"),
    notExists(
      db
        .select({ id: payments.id })
        .from(payments)
        .where(
          and(
            eq(payments.reservationId, reservations.id),
            eq(payments.method, "stripe"),
            eq(payments.type, "rental"),
            eq(payments.status, "pending"),
          ),
        ),
    ),
  )!;

/**
 * Left over from a previous day of the store, `todayStart` being its midnight:
 * a hand-over never recorded (still confirmed, its start before today) or a
 * return never recorded (still ongoing, its end before today). What falls
 * due today is today's departures and returns, never overdue: the home's
 * counters, its overdue list and the reservations list read these two.
 */
export const overdueDepartureSql = (todayStart: Date) =>
  and(eq(reservations.status, "confirmed"), lt(reservations.startDate, todayStart))!;
export const overdueReturnSql = (todayStart: Date) =>
  and(eq(reservations.status, "ongoing"), lt(reservations.endDate, todayStart))!;

/**
 * The figures of the dashboard's home, live from the store's records: the
 * catalog, the customers, the reservations, today's departures and returns,
 * what previous days left over, and the rental payments received (as the
 * sales pages count them, in the store's currency). Today and the month are
 * the store's, in its time zone. `get_dashboard_stats` reads the same figures.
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
  /** Created since the first of the month. */
  reservationsThisMonth: number;
  completedReservations: number;
  /** Requests waiting on the owner (awaitsOwnerDecisionSql): online checkouts underway left out. */
  pendingReservations: number;
  confirmedReservations: number;
  ongoingReservations: number;

  // Today's operations
  todaysDepartures: number;
  todaysReturns: number;

  // Left over from previous days (overdueDepartureSql, overdueReturnSql)
  overdueDepartures: number;
  overdueReturns: number;

  // Financial: rental payments received
  todaysRevenue: number;
  monthlyRevenue: number;
  /** The same stretch of the previous month, to the same day and time: what monthlyRevenue compares with. */
  previousPeriodRevenue: number;
  lastMonthRevenue: number;
  allTimeRevenue: number;

  /** The day and the months these figures cover. */
  calendar: StoreCalendar;
}

export async function getStoreMetrics(
  store: SalesStore,
  options: { timezone: string | null | undefined; now?: Date },
): Promise<StoreMetrics> {
  const storeId = store.id;
  const now = options.now ?? new Date();
  const calendar = getStoreCalendar(now, options.timezone);
  const { todayStart, tomorrowStart, monthStart, lastMonthStart } = calendar;
  const previousMonthNow = sameMomentLastMonth(now, calendar.timezone);

  const [
    productStats,
    customerStats,
    reservationStats,
    departures,
    returns,
    awaitingOwner,
    today,
    month,
    previousPeriod,
    lastMonth,
    allTime,
  ] = await Promise.all([
    db
      .select({
        total: count(),
        active: sql<number>`SUM(CASE WHEN ${products.status} = 'active' THEN 1 ELSE 0 END)`,
        draft: sql<number>`SUM(CASE WHEN ${products.status} = 'draft' THEN 1 ELSE 0 END)`,
      })
      .from(products)
      .where(eq(products.storeId, storeId)),
    db
      .select({
        total: count(),
        newThisMonth: sql<number>`SUM(CASE WHEN ${customers.createdAt} >= ${instantSql(monthStart)} THEN 1 ELSE 0 END)`,
      })
      .from(customers)
      // Test customers and test reservations are left out of the counters.
      .where(and(eq(customers.storeId, storeId), excludeTestCustomers())),
    db
      .select({
        total: count(),
        thisMonth: sql<number>`SUM(CASE WHEN ${reservations.createdAt} >= ${instantSql(monthStart)} THEN 1 ELSE 0 END)`,
        completed: sql<number>`SUM(CASE WHEN ${reservations.status} = 'completed' THEN 1 ELSE 0 END)`,
        confirmed: sql<number>`SUM(CASE WHEN ${reservations.status} = 'confirmed' THEN 1 ELSE 0 END)`,
        ongoing: sql<number>`SUM(CASE WHEN ${reservations.status} = 'ongoing' THEN 1 ELSE 0 END)`,
        overdueDepartures: sql<number>`SUM(CASE WHEN ${overdueDepartureSql(todayStart)} THEN 1 ELSE 0 END)`,
        overdueReturns: sql<number>`SUM(CASE WHEN ${overdueReturnSql(todayStart)} THEN 1 ELSE 0 END)`,
      })
      .from(reservations)
      .where(and(eq(reservations.storeId, storeId), excludeTestReservations())),
    db
      .select({ count: count() })
      .from(reservations)
      .where(
        and(
          eq(reservations.storeId, storeId),
          eq(reservations.status, "confirmed"),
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
          eq(reservations.status, "ongoing"),
          excludeTestReservations(),
          gte(reservations.endDate, todayStart),
          lt(reservations.endDate, tomorrowStart),
        ),
      ),
    db
      .select({ count: count() })
      .from(reservations)
      .where(
        and(eq(reservations.storeId, storeId), awaitsOwnerDecisionSql(), excludeTestReservations()),
      ),
    getReceiptTotals(store, { start: todayStart, end: now }),
    getReceiptTotals(store, { start: monthStart, end: now }),
    getReceiptTotals(store, { start: lastMonthStart, end: previousMonthNow }),
    getReceiptTotals(store, { start: lastMonthStart, end: monthStart }),
    getReceiptTotals(store, { end: now }),
  ]);

  return {
    productCount: productStats[0]?.total || 0,
    activeProductCount: Number(productStats[0]?.active) || 0,
    draftProductCount: Number(productStats[0]?.draft) || 0,

    customerCount: customerStats[0]?.total || 0,
    newCustomersThisMonth: Number(customerStats[0]?.newThisMonth) || 0,

    totalReservations: reservationStats[0]?.total || 0,
    reservationsThisMonth: Number(reservationStats[0]?.thisMonth) || 0,
    completedReservations: Number(reservationStats[0]?.completed) || 0,
    pendingReservations: awaitingOwner[0]?.count || 0,
    confirmedReservations: Number(reservationStats[0]?.confirmed) || 0,
    ongoingReservations: Number(reservationStats[0]?.ongoing) || 0,

    todaysDepartures: departures[0]?.count || 0,
    todaysReturns: returns[0]?.count || 0,

    overdueDepartures: Number(reservationStats[0]?.overdueDepartures) || 0,
    overdueReturns: Number(reservationStats[0]?.overdueReturns) || 0,

    todaysRevenue: today.revenue,
    monthlyRevenue: month.revenue,
    previousPeriodRevenue: previousPeriod.revenue,
    lastMonthRevenue: lastMonth.revenue,
    allTimeRevenue: allTime.revenue,

    calendar,
  };
}
