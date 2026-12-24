import { Suspense } from "react";

import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { getStoreDay, type StoreDay } from "@/lib/dashboard/util.store-day";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getCurrentStore } from "@/lib/store-context";

import { DeviceBreakdown } from "../device-breakdown";
import { FunnelChart, type FunnelStep } from "../funnel-chart";
import { MetricStrip, MetricStripSkeleton } from "../metric-strip";
import { parsePeriod, type Period } from "../period";
import { createAnalyticsNumberFormat } from "../analytics-number-format";
import { TopProductsAnalytics } from "../top-products-analytics";
import { TrendChart } from "../trend-chart";
import { getRawEventStats, getTopProductsByViews, getTrafficStats, getTrendData } from "./queries";
import { TrafficAnalyticsContent } from "./traffic-analytics-content";
import {
  DevicesSkeleton,
  FunnelSkeleton,
  TopProductsSkeleton,
  TrendChartSkeleton,
} from "./traffic-analytics-skeleton";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface TrafficAnalyticsPageProps {
  searchParams: Promise<{ period?: string }>;
}

interface TrafficSectionProps {
  storeId: string;
  period: Period;
  today: StoreDay;
}

async function TrafficStatsSection({ storeId, period, today }: TrafficSectionProps) {
  const t = await getTranslations("dashboard.analytics");
  const { intl } = await getRequestFormatLocale();
  const formatCount = createAnalyticsNumberFormat(intl);
  const formatRate = createAnalyticsNumberFormat(intl, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  // Try aggregated stats first, fallback to raw events
  let stats = await getTrafficStats(storeId, period, today);

  // If no aggregated data, try raw events
  // Note: MySQL returns strings for aggregated values, so use Number() for comparison
  if (Number(stats.visitors) === 0 && Number(stats.productViews) === 0) {
    stats = await getRawEventStats(storeId, period, today);
  }

  // Visitors, the rate and orders are the curve's tabs.
  return (
    <MetricStrip
      metrics={[
        {
          key: "visitors",
          label: t("visitors"),
          value: formatCount(Number(stats.visitors)),
          trend: stats.visitorsChange,
          detail: t("vsPreviousPeriod"),
          charted: true,
        },
        {
          key: "productViews",
          label: t("productViews"),
          value: formatCount(Number(stats.productViews)),
          trend: stats.viewsChange,
          detail: t("vsPreviousPeriod"),
        },
        {
          key: "rate",
          label: t("conversionRate"),
          value: formatRate(Number(stats.conversionRate) / 100),
          trend: stats.conversionRateChange,
          detail: t("vsPreviousPeriod"),
          charted: true,
        },
        {
          key: "conversions",
          label: t("conversions"),
          value: formatCount(Number(stats.conversions)),
          trend: stats.conversionsChange,
          detail: t("vsPreviousPeriod"),
          charted: true,
        },
      ]}
    />
  );
}

async function TrendChartSection({ storeId, period, today }: TrafficSectionProps) {
  const { intl } = await getRequestFormatLocale();
  const data = await getTrendData(storeId, period, today, intl);
  return <TrendChart data={data} />;
}

async function FunnelSection({ storeId, period, today }: TrafficSectionProps) {
  const t = await getTranslations("dashboard.analytics");
  let stats = await getTrafficStats(storeId, period, today);

  if (stats.visitors === 0) {
    stats = await getRawEventStats(storeId, period, today);
  }

  // Translate funnel labels
  const funnel: FunnelStep[] = [
    { label: t("funnel.visitors"), value: stats.funnel[0]?.value || 0 },
    { label: t("funnel.productViews"), value: stats.funnel[1]?.value || 0 },
    { label: t("funnel.cartAdditions"), value: stats.funnel[2]?.value || 0 },
    { label: t("funnel.orders"), value: stats.funnel[3]?.value || 0 },
  ];

  return <FunnelChart steps={funnel} />;
}

async function DeviceSection({ storeId, period, today }: TrafficSectionProps) {
  let stats = await getTrafficStats(storeId, period, today);

  if (stats.visitors === 0) {
    stats = await getRawEventStats(storeId, period, today);
  }

  return <DeviceBreakdown data={stats.devices} />;
}

async function TopProductsByViewsSection({ storeId, period, today }: TrafficSectionProps) {
  const products = await getTopProductsByViews(storeId, period, today);
  return <TopProductsAnalytics products={products} />;
}

export default async function TrafficAnalyticsPage({ searchParams }: TrafficAnalyticsPageProps) {
  const store = await getCurrentStore();
  const { period: periodParam } = await searchParams;
  const period = parsePeriod(periodParam);

  if (!store) {
    redirect("/onboarding");
  }

  const today = getStoreDay(new Date(), store.settings?.timezone);

  return (
    <TrafficAnalyticsContent
      metrics={
        <Suspense fallback={<MetricStripSkeleton />}>
          <TrafficStatsSection storeId={store.id} period={period} today={today} />
        </Suspense>
      }
      trendChart={
        <Suspense fallback={<TrendChartSkeleton />}>
          <TrendChartSection storeId={store.id} period={period} today={today} />
        </Suspense>
      }
      funnel={
        <Suspense fallback={<FunnelSkeleton />}>
          <FunnelSection storeId={store.id} period={period} today={today} />
        </Suspense>
      }
      topProducts={
        <Suspense fallback={<TopProductsSkeleton />}>
          <TopProductsByViewsSection storeId={store.id} period={period} today={today} />
        </Suspense>
      }
      devices={
        <Suspense fallback={<DevicesSkeleton />}>
          <DeviceSection storeId={store.id} period={period} today={today} />
        </Suspense>
      }
    />
  );
}
