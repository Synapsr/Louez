import { and, count, eq, gte, lt, lte, ne, sql } from "drizzle-orm";

import { db, excludeTestReservations } from "@louez/db";
import {
  dailyStats,
  pageViews,
  productStats,
  products,
  reservationItems,
  reservations,
  storefrontEvents,
} from "@louez/db";
import { toStoreDate } from "@louez/utils";

import { RAW_TRAFFIC_RETENTION_DAYS, toTrafficDay } from "@/lib/analytics/util.traffic-day";
import { getStoreDayStart, type StoreDay } from "@/lib/dashboard/util.store-day";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { DeviceStats } from "../device-breakdown";
import type { FunnelStep } from "../funnel-chart";
import { getPeriodConfig, type Period } from "../period";
import type { TopProductData } from "../top-products-analytics";
import type { TrendDataPoint } from "../trend-chart";

type NumericValue = number | string | null | undefined;

interface DayTraffic {
  visitors: number;
  pageViews: number;
  conversions: number;
}

const toNumber = (value: NumericValue) => Number(value) || 0;

/** The last moment before an instant: the bounds below are inclusive. */
const justBefore = (date: Date) => new Date(date.getTime() - 1);

/** The period and the one before it, as days of the store's. */
const getPeriodBounds = (period: Period, today: StoreDay) => {
  const { days } = getPeriodConfig(period);
  const startDate = getStoreDayStart(today, 1 - days);

  return {
    days,
    startDate,
    endDate: justBefore(today.tomorrowStart),
    prevStartDate: getStoreDayStart(today, 1 - 2 * days),
    prevEndDate: justBefore(startDate),
  };
};

const getRawTrafficStats = async (storeId: string, startDate: Date, endDate: Date) => {
  const [pageViewStats, eventStats] = await Promise.all([
    db
      .select({
        pageViews: count(),
        uniqueVisitors: sql<number>`COUNT(DISTINCT ${pageViews.sessionId})`,
        mobileVisitors: sql<number>`COUNT(DISTINCT CASE WHEN ${pageViews.device} = 'mobile' THEN ${pageViews.sessionId} END)`,
        tabletVisitors: sql<number>`COUNT(DISTINCT CASE WHEN ${pageViews.device} = 'tablet' THEN ${pageViews.sessionId} END)`,
        desktopVisitors: sql<number>`COUNT(DISTINCT CASE WHEN ${pageViews.device} = 'desktop' THEN ${pageViews.sessionId} END)`,
      })
      .from(pageViews)
      .where(
        and(
          eq(pageViews.storeId, storeId),
          gte(pageViews.createdAt, startDate),
          lte(pageViews.createdAt, endDate),
        ),
      ),
    db
      .select({
        cartAdditions: sql<number>`SUM(CASE WHEN ${storefrontEvents.eventType} = 'add_to_cart' THEN 1 ELSE 0 END)`,
        checkoutCompleted: sql<number>`SUM(CASE WHEN ${storefrontEvents.eventType} = 'checkout_completed' THEN 1 ELSE 0 END)`,
      })
      .from(storefrontEvents)
      .where(
        and(
          eq(storefrontEvents.storeId, storeId),
          gte(storefrontEvents.createdAt, startDate),
          lte(storefrontEvents.createdAt, endDate),
        ),
      ),
  ]);

  const pageView = pageViewStats[0];
  const event = eventStats[0];

  return {
    pageViews: toNumber(pageView?.pageViews),
    uniqueVisitors: toNumber(pageView?.uniqueVisitors),
    cartAdditions: toNumber(event?.cartAdditions),
    checkoutCompleted: toNumber(event?.checkoutCompleted),
    mobileVisitors: toNumber(pageView?.mobileVisitors),
    tabletVisitors: toNumber(pageView?.tabletVisitors),
    desktopVisitors: toNumber(pageView?.desktopVisitors),
  };
};

/**
 * Recent product views are rebuilt from both raw sources so modal opens and
 * direct product pages are treated alike. Older periods use the daily rollup,
 * because raw analytics are intentionally kept for a limited time.
 */
const getProductViewCount = async (
  storeId: string,
  startDate: Date,
  endDate: Date,
  today: StoreDay,
) => {
  const retentionStart = getStoreDayStart(today, 1 - RAW_TRAFFIC_RETENTION_DAYS);
  const rawStart = startDate > retentionStart ? startDate : retentionStart;
  const hasRawWindow = rawStart <= endDate;
  const historicalEnd = hasRawWindow ? justBefore(rawStart) : endDate;

  const historicalPromise =
    startDate <= historicalEnd
      ? db
          .select({
            count: sql<number>`COALESCE(SUM(${dailyStats.productViews}), 0)`,
          })
          .from(dailyStats)
          .where(
            and(
              eq(dailyStats.storeId, storeId),
              gte(dailyStats.date, toTrafficDay(startDate, today.timezone)),
              lte(dailyStats.date, toTrafficDay(historicalEnd, today.timezone)),
            ),
          )
      : Promise.resolve([]);

  const directViewsPromise = hasRawWindow
    ? db
        .select({ count: count() })
        .from(pageViews)
        .where(
          and(
            eq(pageViews.storeId, storeId),
            eq(pageViews.page, "product"),
            gte(pageViews.createdAt, rawStart),
            lte(pageViews.createdAt, endDate),
          ),
        )
    : Promise.resolve([]);

  const modalViewsPromise = hasRawWindow
    ? db
        .select({ count: count() })
        .from(storefrontEvents)
        .where(
          and(
            eq(storefrontEvents.storeId, storeId),
            eq(storefrontEvents.eventType, "product_view"),
            gte(storefrontEvents.createdAt, rawStart),
            lte(storefrontEvents.createdAt, endDate),
          ),
        )
    : Promise.resolve([]);

  const [historical, directViews, modalViews] = await Promise.all([
    historicalPromise,
    directViewsPromise,
    modalViewsPromise,
  ]);

  return (
    toNumber(historical[0]?.count) +
    toNumber(directViews[0]?.count) +
    toNumber(modalViews[0]?.count)
  );
};

export async function getTrafficStats(storeId: string, period: Period, today: StoreDay) {
  const { startDate, endDate, prevStartDate, prevEndDate } = getPeriodBounds(period, today);
  const trafficDay = (date: Date) => toTrafficDay(date, today.timezone);

  try {
    const [currentStats, prevStats, todayStats, productViews, prevProductViews] = await Promise.all(
      [
        db
          .select({
            uniqueVisitors: sql<number>`COALESCE(SUM(${dailyStats.uniqueVisitors}), 0)`,
            cartAdditions: sql<number>`COALESCE(SUM(${dailyStats.cartAdditions}), 0)`,
            checkoutCompleted: sql<number>`COALESCE(SUM(${dailyStats.checkoutCompleted}), 0)`,
            mobileVisitors: sql<number>`COALESCE(SUM(${dailyStats.mobileVisitors}), 0)`,
            tabletVisitors: sql<number>`COALESCE(SUM(${dailyStats.tabletVisitors}), 0)`,
            desktopVisitors: sql<number>`COALESCE(SUM(${dailyStats.desktopVisitors}), 0)`,
          })
          .from(dailyStats)
          .where(
            and(
              eq(dailyStats.storeId, storeId),
              gte(dailyStats.date, trafficDay(startDate)),
              lt(dailyStats.date, trafficDay(today.now)),
            ),
          ),
        db
          .select({
            uniqueVisitors: sql<number>`COALESCE(SUM(${dailyStats.uniqueVisitors}), 0)`,
            checkoutCompleted: sql<number>`COALESCE(SUM(${dailyStats.checkoutCompleted}), 0)`,
          })
          .from(dailyStats)
          .where(
            and(
              eq(dailyStats.storeId, storeId),
              gte(dailyStats.date, trafficDay(prevStartDate)),
              lt(dailyStats.date, trafficDay(startDate)),
            ),
          ),
        getRawTrafficStats(storeId, today.todayStart, endDate),
        getProductViewCount(storeId, startDate, endDate, today),
        getProductViewCount(storeId, prevStartDate, prevEndDate, today),
      ],
    );

    const current = currentStats[0];
    const prev = prevStats[0];
    const visitors = toNumber(current?.uniqueVisitors) + todayStats.uniqueVisitors;
    const cartAdditions = toNumber(current?.cartAdditions) + todayStats.cartAdditions;
    const conversions = toNumber(current?.checkoutCompleted) + todayStats.checkoutCompleted;
    const prevVisitors = toNumber(prev?.uniqueVisitors);
    const prevConversions = toNumber(prev?.checkoutCompleted);

    // Calculate changes
    const visitorsChange = prevVisitors > 0 ? ((visitors - prevVisitors) / prevVisitors) * 100 : 0;
    const viewsChange =
      prevProductViews > 0 ? ((productViews - prevProductViews) / prevProductViews) * 100 : 0;
    const conversionsChange =
      prevConversions > 0 ? ((conversions - prevConversions) / prevConversions) * 100 : 0;

    // Calculate conversion rate
    const conversionRate = visitors > 0 ? (conversions / visitors) * 100 : 0;
    const prevConversionRate = prevVisitors > 0 ? (prevConversions / prevVisitors) * 100 : 0;
    const conversionRateChange = prevConversionRate > 0 ? conversionRate - prevConversionRate : 0;

    return {
      visitors,
      visitorsChange,
      productViews,
      viewsChange,
      conversions,
      conversionsChange,
      conversionRate,
      conversionRateChange,
      devices: {
        mobile: toNumber(current?.mobileVisitors) + todayStats.mobileVisitors,
        tablet: toNumber(current?.tabletVisitors) + todayStats.tabletVisitors,
        desktop: toNumber(current?.desktopVisitors) + todayStats.desktopVisitors,
      } satisfies DeviceStats,
      funnel: [
        { label: "Visiteurs", value: visitors },
        { label: "Vues produits", value: productViews },
        { label: "Ajouts panier", value: cartAdditions },
        { label: "Commandes", value: conversions },
      ] as FunnelStep[],
    };
  } catch (error) {
    console.error("[Analytics] Error fetching traffic stats:", error);
    // Return default values on error
    return {
      visitors: 0,
      visitorsChange: 0,
      productViews: 0,
      viewsChange: 0,
      conversions: 0,
      conversionsChange: 0,
      conversionRate: 0,
      conversionRateChange: 0,
      devices: { mobile: 0, tablet: 0, desktop: 0 } as DeviceStats,
      funnel: [
        { label: "Visiteurs", value: 0 },
        { label: "Vues produits", value: 0 },
        { label: "Ajouts panier", value: 0 },
        { label: "Commandes", value: 0 },
      ] as FunnelStep[],
    };
  }
}

export async function getTrendData(
  storeId: string,
  period: Period,
  today: StoreDay,
  locale: string,
): Promise<TrendDataPoint[]> {
  const { days, startDate, endDate } = getPeriodBounds(period, today);

  // Every day of the period, even those without data
  const toPoint = (offset: number, stat?: DayTraffic): TrendDataPoint => {
    const day = getStoreDayStart(today, offset);
    return {
      date: toStoreDate(day, today.timezone),
      label: formatStoreDate(day, today.timezone, days > 30 ? "COMPACT_DATE" : "EEE dd", locale),
      visitors: toNumber(stat?.visitors),
      pageViews: toNumber(stat?.pageViews),
      conversions: toNumber(stat?.conversions),
    };
  };
  const offsets = Array.from({ length: days }, (_, index) => index + 1 - days);

  try {
    const [stats, todayStats] = await Promise.all([
      db
        .select({
          date: dailyStats.date,
          visitors: dailyStats.uniqueVisitors,
          pageViews: dailyStats.pageViews,
          conversions: dailyStats.checkoutCompleted,
        })
        .from(dailyStats)
        .where(
          and(
            eq(dailyStats.storeId, storeId),
            gte(dailyStats.date, toTrafficDay(startDate, today.timezone)),
            lt(dailyStats.date, toTrafficDay(today.now, today.timezone)),
          ),
        ),
      getRawTrafficStats(storeId, today.todayStart, endDate),
    ]);

    const statsByDay = new Map<string, DayTraffic>(
      stats.map((stat) => [toStoreDate(stat.date, "UTC"), stat]),
    );
    statsByDay.set(toStoreDate(today.now, today.timezone), {
      visitors: todayStats.uniqueVisitors,
      pageViews: todayStats.pageViews,
      conversions: todayStats.checkoutCompleted,
    });

    return offsets.map((offset) =>
      toPoint(offset, statsByDay.get(toStoreDate(getStoreDayStart(today, offset), today.timezone))),
    );
  } catch (error) {
    console.error("[Analytics] Error fetching trend data:", error);
    return offsets.map((offset) => toPoint(offset));
  }
}

export async function getTopProductsByViews(
  storeId: string,
  period: Period,
  today: StoreDay,
): Promise<TopProductData[]> {
  const { startDate, endDate } = getPeriodBounds(period, today);
  const retentionStart = getStoreDayStart(today, 1 - RAW_TRAFFIC_RETENTION_DAYS);
  const rawStart = startDate > retentionStart ? startDate : retentionStart;
  const eventProductId = sql<string>`JSON_UNQUOTE(JSON_EXTRACT(${storefrontEvents.metadata}, '$.productId'))`;

  try {
    const [historicalProducts, directViews, modalViews, cartAdditions, productConversions] =
      await Promise.all([
        startDate < rawStart
          ? db
              .select({
                productId: productStats.productId,
                productName: products.name,
                views: sql<number>`COALESCE(SUM(${productStats.views}), 0)`,
                cartAdditions: sql<number>`COALESCE(SUM(${productStats.cartAdditions}), 0)`,
              })
              .from(productStats)
              .innerJoin(products, eq(productStats.productId, products.id))
              .where(
                and(
                  eq(productStats.storeId, storeId),
                  gte(productStats.date, toTrafficDay(startDate, today.timezone)),
                  lt(productStats.date, toTrafficDay(rawStart, today.timezone)),
                ),
              )
              .groupBy(productStats.productId, products.name)
          : Promise.resolve([]),
        db
          .select({
            productId: pageViews.productId,
            productName: products.name,
            views: count(),
          })
          .from(pageViews)
          .innerJoin(products, eq(pageViews.productId, products.id))
          .where(
            and(
              eq(pageViews.storeId, storeId),
              eq(pageViews.page, "product"),
              gte(pageViews.createdAt, rawStart),
              lte(pageViews.createdAt, endDate),
            ),
          )
          .groupBy(pageViews.productId, products.name),
        db
          .select({
            productId: eventProductId,
            productName: products.name,
            views: count(),
          })
          .from(storefrontEvents)
          .innerJoin(products, eq(products.id, eventProductId))
          .where(
            and(
              eq(storefrontEvents.storeId, storeId),
              eq(storefrontEvents.eventType, "product_view"),
              gte(storefrontEvents.createdAt, rawStart),
              lte(storefrontEvents.createdAt, endDate),
            ),
          )
          .groupBy(eventProductId, products.name),
        db
          .select({
            productId: eventProductId,
            productName: products.name,
            cartAdditions: count(),
          })
          .from(storefrontEvents)
          .innerJoin(products, eq(products.id, eventProductId))
          .where(
            and(
              eq(storefrontEvents.storeId, storeId),
              eq(storefrontEvents.eventType, "add_to_cart"),
              gte(storefrontEvents.createdAt, rawStart),
              lte(storefrontEvents.createdAt, endDate),
            ),
          )
          .groupBy(eventProductId, products.name),
        db
          .select({
            productId: reservationItems.productId,
            productName: products.name,
            conversions: sql<number>`COUNT(DISTINCT ${reservations.id})`,
          })
          .from(reservationItems)
          .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
          .innerJoin(products, eq(reservationItems.productId, products.id))
          .where(
            and(
              eq(reservations.storeId, storeId),
              ne(reservations.status, "cancelled"),
              // Test reservations are left out of the figures.
              excludeTestReservations(),
              gte(reservations.createdAt, startDate),
              lte(reservations.createdAt, endDate),
            ),
          )
          .groupBy(reservationItems.productId, products.name),
      ]);

    const topProducts = new Map<string, TopProductData>();
    const getProduct = (productId: string, productName: string) => {
      const existing = topProducts.get(productId);
      if (existing) return existing;

      const product = {
        productId,
        productName,
        views: 0,
        cartAdditions: 0,
        conversions: 0,
      } satisfies TopProductData;
      topProducts.set(productId, product);
      return product;
    };

    for (const row of historicalProducts) {
      getProduct(row.productId, row.productName).views += toNumber(row.views);
      getProduct(row.productId, row.productName).cartAdditions += toNumber(row.cartAdditions);
    }
    for (const row of directViews) {
      if (!row.productId) continue;
      getProduct(row.productId, row.productName).views += toNumber(row.views);
    }
    for (const row of modalViews) {
      if (!row.productId) continue;
      getProduct(row.productId, row.productName).views += toNumber(row.views);
    }
    for (const row of cartAdditions) {
      if (!row.productId) continue;
      getProduct(row.productId, row.productName).cartAdditions += toNumber(row.cartAdditions);
    }
    for (const row of productConversions) {
      if (!row.productId) continue;
      getProduct(row.productId, row.productName).conversions += toNumber(row.conversions);
    }

    return [...topProducts.values()]
      .filter((product) => product.views > 0)
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);
  } catch (error) {
    console.error("[Analytics] Error fetching top products by views:", error);
    return [];
  }
}

// Fallback: Get stats from raw events if dailyStats is empty
export async function getRawEventStats(storeId: string, period: Period, today: StoreDay) {
  const { startDate, endDate } = getPeriodBounds(period, today);

  try {
    const [rawStats, productViews] = await Promise.all([
      getRawTrafficStats(storeId, startDate, endDate),
      getProductViewCount(storeId, startDate, endDate, today),
    ]);
    const visitors = rawStats.uniqueVisitors;
    const checkouts = rawStats.checkoutCompleted;
    const conversionRate = visitors > 0 ? (checkouts / visitors) * 100 : 0;

    return {
      visitors,
      visitorsChange: 0,
      productViews,
      viewsChange: 0,
      conversions: checkouts,
      conversionsChange: 0,
      conversionRate,
      conversionRateChange: 0,
      devices: {
        mobile: rawStats.mobileVisitors,
        tablet: rawStats.tabletVisitors,
        desktop: rawStats.desktopVisitors,
      } satisfies DeviceStats,
      funnel: [
        { label: "Visiteurs", value: visitors },
        { label: "Vues produits", value: productViews },
        { label: "Ajouts panier", value: rawStats.cartAdditions },
        { label: "Commandes", value: checkouts },
      ] as FunnelStep[],
    };
  } catch (error) {
    console.error("[Analytics] Error fetching raw event stats:", error);
    return {
      visitors: 0,
      visitorsChange: 0,
      productViews: 0,
      viewsChange: 0,
      conversions: 0,
      conversionsChange: 0,
      conversionRate: 0,
      conversionRateChange: 0,
      devices: { mobile: 0, tablet: 0, desktop: 0 } as DeviceStats,
      funnel: [
        { label: "Visiteurs", value: 0 },
        { label: "Vues produits", value: 0 },
        { label: "Ajouts panier", value: 0 },
        { label: "Commandes", value: 0 },
      ] as FunnelStep[],
    };
  }
}
