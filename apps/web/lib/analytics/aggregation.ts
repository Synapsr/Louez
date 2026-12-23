import { format, subDays } from "date-fns";
import { and, count, eq, gte, inArray, isNotNull, lt, sql, type SQL } from "drizzle-orm";

import {
  dailyStats,
  db,
  excludeTestReservations,
  pageViews,
  productStats,
  reservations,
  storefrontEvents,
  stores,
} from "@louez/db";
import { storeDayOf, storeDayStart } from "@louez/utils";

import { bucketIndexSql } from "@/lib/dashboard/util.bucket-sql";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";

import {
  getDaysToRollUp,
  isDayRolledUp,
  RAW_TRAFFIC_RETENTION_DAYS,
  trafficDayKey,
} from "./util.traffic-day";

/** Holds the day before of every store, whatever its time zone. */
const RECENT_DAYS = 3;

const INSERT_BATCH = 500;

const readRollups = (where: SQL | undefined) =>
  db
    .select({
      storeId: dailyStats.storeId,
      date: dailyStats.date,
      updatedAt: dailyStats.updatedAt,
    })
    .from(dailyStats)
    .where(where);

const countWhen = (condition: SQL) =>
  sql<number>`COALESCE(SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`.mapWith(Number);

const visitorsWhen = (condition: SQL) =>
  sql<number>`COUNT(DISTINCT CASE WHEN ${condition} THEN ${pageViews.sessionId} END)`.mapWith(
    Number,
  );

/**
 * A store's traffic on each of `days` days from `firstDay`, counted from the raw
 * page views and events in one grouped query per source.
 */
const countTraffic = async (storeId: string, firstDay: number, days: number, timezone: string) => {
  // The start of the day after the last opens a bucket no row falls in, so a
  // single day still gives the two buckets the sort needs.
  const starts = Array.from({ length: days + 1 }, (_, i) => storeDayStart(firstDay + i, timezone));
  const from = storeDayStart(firstDay, timezone);
  const until = storeDayStart(firstDay + days, timezone);
  const viewDay = bucketIndexSql(pageViews.createdAt, starts).mapWith(Number);
  const eventDay = bucketIndexSql(storefrontEvents.createdAt, starts).mapWith(Number);
  const reservationDay = bucketIndexSql(reservations.createdAt, starts).mapWith(Number);
  const views = and(
    eq(pageViews.storeId, storeId),
    gte(pageViews.createdAt, from),
    lt(pageViews.createdAt, until),
  );
  const events = and(
    eq(storefrontEvents.storeId, storeId),
    gte(storefrontEvents.createdAt, from),
    lt(storefrontEvents.createdAt, until),
  );
  const eventProductId = sql<string>`JSON_UNQUOTE(JSON_EXTRACT(${storefrontEvents.metadata}, '$.productId'))`;

  const [viewRows, eventRows, reservationRows, productViewRows, productCartRows] =
    await Promise.all([
      db
        .select({
          index: viewDay,
          pageViews: count(),
          uniqueVisitors: sql<number>`COUNT(DISTINCT ${pageViews.sessionId})`.mapWith(Number),
          productViews: countWhen(sql`${pageViews.page} = 'product'`),
          mobileVisitors: visitorsWhen(sql`${pageViews.device} = 'mobile'`),
          tabletVisitors: visitorsWhen(sql`${pageViews.device} = 'tablet'`),
          desktopVisitors: visitorsWhen(sql`${pageViews.device} = 'desktop'`),
        })
        .from(pageViews)
        .where(views)
        .groupBy(viewDay),
      db
        .select({
          index: eventDay,
          cartAdditions: countWhen(sql`${storefrontEvents.eventType} = 'add_to_cart'`),
          checkoutStarted: countWhen(sql`${storefrontEvents.eventType} = 'checkout_started'`),
          checkoutCompleted: countWhen(sql`${storefrontEvents.eventType} = 'checkout_completed'`),
        })
        .from(storefrontEvents)
        .where(events)
        .groupBy(eventDay),
      db
        .select({
          index: reservationDay,
          reservationsCreated: countWhen(sql`${reservations.status} != 'cancelled'`),
          reservationsConfirmed: countWhen(
            sql`${reservations.status} IN ('confirmed', 'ongoing', 'completed')`,
          ),
        })
        .from(reservations)
        .where(
          and(
            eq(reservations.storeId, storeId),
            gte(reservations.createdAt, from),
            lt(reservations.createdAt, until),
            // Test reservations are left out of the figures.
            excludeTestReservations(),
          ),
        )
        .groupBy(reservationDay),
      db
        .select({ index: viewDay, productId: pageViews.productId, views: count() })
        .from(pageViews)
        .where(and(views, isNotNull(pageViews.productId)))
        .groupBy(viewDay, pageViews.productId),
      db
        .select({ index: eventDay, productId: eventProductId, cartAdditions: count() })
        .from(storefrontEvents)
        .where(and(events, eq(storefrontEvents.eventType, "add_to_cart")))
        .groupBy(eventDay, eventProductId),
    ]);

  const viewsOf = new Map(viewRows.map((row) => [row.index, row]));
  const eventsOf = new Map(eventRows.map((row) => [row.index, row]));
  const reservationsOf = new Map(reservationRows.map((row) => [row.index, row]));
  const productCarts = new Map(
    productCartRows.map((row) => [`${row.index}:${row.productId}`, row.cartAdditions]),
  );

  return {
    // A day without traffic has its row too: it was counted, and found empty.
    daily: Array.from({ length: days }, (_, index) => {
      const dayViews = viewsOf.get(index);
      const dayEvents = eventsOf.get(index);
      const dayReservations = reservationsOf.get(index);
      return {
        date: trafficDayKey(firstDay + index),
        pageViews: dayViews?.pageViews ?? 0,
        uniqueVisitors: dayViews?.uniqueVisitors ?? 0,
        productViews: dayViews?.productViews ?? 0,
        cartAdditions: dayEvents?.cartAdditions ?? 0,
        checkoutStarted: dayEvents?.checkoutStarted ?? 0,
        checkoutCompleted: dayEvents?.checkoutCompleted ?? 0,
        reservationsCreated: dayReservations?.reservationsCreated ?? 0,
        reservationsConfirmed: dayReservations?.reservationsConfirmed ?? 0,
        mobileVisitors: dayViews?.mobileVisitors ?? 0,
        tabletVisitors: dayViews?.tabletVisitors ?? 0,
        desktopVisitors: dayViews?.desktopVisitors ?? 0,
      };
    }),
    products: productViewRows.flatMap((row) =>
      row.productId
        ? {
            date: trafficDayKey(firstDay + row.index),
            productId: row.productId,
            views: row.views,
            cartAdditions: productCarts.get(`${row.index}:${row.productId}`) ?? 0,
          }
        : [],
    ),
  };
};

/** Replace a store's rollups of these days, all or none: a run cut short leaves the days to the next. */
const writeRollups = async (
  storeId: string,
  { daily, products }: Awaited<ReturnType<typeof countTraffic>>,
  now: Date,
) => {
  await db.transaction(async (tx) => {
    for (const { date, ...figures } of daily) {
      await tx
        .insert(dailyStats)
        .values({ storeId, date, ...figures, updatedAt: now })
        .onDuplicateKeyUpdate({ set: { ...figures, updatedAt: now } });
    }
    await tx.delete(productStats).where(
      and(
        eq(productStats.storeId, storeId),
        inArray(
          productStats.date,
          daily.map((day) => day.date),
        ),
      ),
    );
    for (let from = 0; from < products.length; from += INSERT_BATCH) {
      await tx
        .insert(productStats)
        .values(
          products
            .slice(from, from + INSERT_BATCH)
            .map((product) => ({ storeId, ...product, updatedAt: now })),
        );
    }
  });
};

/**
 * Roll up each store's past days of storefront traffic into dailyStats and
 * productStats, which the traffic page reads. A day is the store's own, and is
 * rolled up by the first run after it ends: the job runs once an hour, and
 * makes up the days earlier runs missed (getDaysToRollUp). A second run writes
 * the same figures. Sales are not rolled up: the dashboard and the statistics
 * procedures compute them live from payments
 * (packages/api/src/services/sales-analytics.ts).
 */
export async function aggregateDailyAnalytics(now = new Date()) {
  const [allStores, recent] = await Promise.all([
    db
      .select({ id: stores.id, settings: stores.settings, createdAt: stores.createdAt })
      .from(stores)
      .where(eq(stores.onboardingCompleted, true)),
    readRollups(gte(dailyStats.date, subDays(now, RECENT_DAYS))),
  ]);
  const recentByStore = Map.groupBy(recent, (rollup) => rollup.storeId);

  const results = { storesProcessed: 0, dailyStatsCreated: 0, productStatsCreated: 0 };

  for (const store of allStores) {
    const timezone = resolveStoreTimezone(store.settings?.timezone);
    const yesterday = storeDayOf(now, timezone) - 1;
    if (isDayRolledUp(yesterday, timezone, recentByStore.get(store.id) ?? [])) continue;

    try {
      const days = getDaysToRollUp({
        now,
        timezone,
        openedAt: store.createdAt,
        rollups: await readRollups(
          and(
            eq(dailyStats.storeId, store.id),
            gte(dailyStats.date, subDays(now, RAW_TRAFFIC_RETENTION_DAYS)),
          ),
        ),
      });
      const [firstDay] = days;
      if (firstDay === undefined) continue;

      const traffic = await countTraffic(store.id, firstDay, days.length, timezone);
      await writeRollups(store.id, traffic, now);
      results.storesProcessed++;
      results.dailyStatsCreated += traffic.daily.length;
      results.productStatsCreated += traffic.products.length;
    } catch (error) {
      console.error(`[Analytics] Error aggregating for store ${store.id}:`, error);
    }
  }

  console.log(`[Analytics] Aggregation complete:`, results);
  return results;
}

/**
 * Clean up old raw analytics data (older than RAW_TRAFFIC_RETENTION_DAYS).
 * This keeps the database lean while preserving aggregated stats.
 */
export async function cleanupOldAnalyticsData() {
  const cutoffDate = subDays(new Date(), RAW_TRAFFIC_RETENTION_DAYS);

  console.log(`[Analytics] Cleaning up data older than ${format(cutoffDate, "yyyy-MM-dd")}`);

  // Delete old page views
  await db.delete(pageViews).where(lt(pageViews.createdAt, cutoffDate));

  // Delete old storefront events
  await db.delete(storefrontEvents).where(lt(storefrontEvents.createdAt, cutoffDate));

  console.log(`[Analytics] Cleanup complete`);

  return {
    success: true,
    cutoffDate: format(cutoffDate, "yyyy-MM-dd"),
  };
}
