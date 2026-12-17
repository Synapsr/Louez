import { Suspense } from "react";

import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { Skeleton } from "@louez/ui";

import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getCurrentStore } from "@/lib/store-context";

import { AnalyticsSection } from "../analytics-section";
import { DeviceBreakdown } from "../device-breakdown";
import { FunnelChart, type FunnelStep } from "../funnel-chart";
import { MetricSelectionProvider } from "../metric-selection";
import { MetricStrip, MetricStripSkeleton } from "../metric-strip";
import { parsePeriod, type Period } from "../period";
import { createAnalyticsNumberFormat } from "../analytics-number-format";
import { TopProductsAnalytics } from "../top-products-analytics";
import { TrendChart } from "../trend-chart";
import { getRawEventStats, getTopProductsByViews, getTrafficStats, getTrendData } from "./queries";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface TrafficAnalyticsPageProps {
  searchParams: Promise<{ period?: string }>;
}

async function TrafficStatsSection({ storeId, period }: { storeId: string; period: Period }) {
  const t = await getTranslations("dashboard.analytics");
  const { intl } = await getRequestFormatLocale();
  const formatCount = createAnalyticsNumberFormat(intl);
  const formatRate = createAnalyticsNumberFormat(intl, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  // Try aggregated stats first, fallback to raw events
  let stats = await getTrafficStats(storeId, period);

  // If no aggregated data, try raw events
  // Note: MySQL returns strings for aggregated values, so use Number() for comparison
  if (Number(stats.visitors) === 0 && Number(stats.productViews) === 0) {
    stats = await getRawEventStats(storeId, period);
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

async function TrendChartSection({ storeId, period }: { storeId: string; period: Period }) {
  const { dateFns } = await getRequestFormatLocale();
  const data = await getTrendData(storeId, period, dateFns);
  return <TrendChart data={data} />;
}

async function FunnelSection({ storeId, period }: { storeId: string; period: Period }) {
  const t = await getTranslations("dashboard.analytics");
  let stats = await getTrafficStats(storeId, period);

  if (stats.visitors === 0) {
    stats = await getRawEventStats(storeId, period);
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

async function DeviceSection({ storeId, period }: { storeId: string; period: Period }) {
  let stats = await getTrafficStats(storeId, period);

  if (stats.visitors === 0) {
    stats = await getRawEventStats(storeId, period);
  }

  return <DeviceBreakdown data={stats.devices} />;
}

async function TopProductsByViewsSection({ storeId, period }: { storeId: string; period: Period }) {
  const products = await getTopProductsByViews(storeId, period);
  return <TopProductsAnalytics products={products} />;
}

/** Suspense fallbacks drawn in the shape of the blocks they stand for. */
function FunnelSkeleton() {
  return (
    <div className="space-y-l">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="space-y-s">
          <div className="flex items-center justify-between gap-l">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-14" />
          </div>
          <Skeleton className="h-7 w-full corner-m" />
        </div>
      ))}
    </div>
  );
}

function TopProductsSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex h-12 items-center gap-xl px-m">
          <Skeleton className="size-5 corner-s" />
          <Skeleton className="h-4 w-full max-w-56" />
          <Skeleton className="ml-auto h-4 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

function DevicesSkeleton() {
  return (
    <div className="space-y-xl">
      <Skeleton className="h-2.5 w-full corner-full" />
      <div className="space-y-m">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-l">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default async function TrafficAnalyticsPage({ searchParams }: TrafficAnalyticsPageProps) {
  const t = await getTranslations("dashboard.analytics");
  const store = await getCurrentStore();
  const { period: periodParam } = await searchParams;
  const period = parsePeriod(periodParam);

  if (!store) {
    redirect("/onboarding");
  }

  return (
    <MetricSelectionProvider initial="visitors">
      <div className="flex flex-col gap-xxl sm:gap-[calc(var(--space-xxl)*1.5)]">
        <Suspense fallback={<MetricStripSkeleton />}>
          <TrafficStatsSection storeId={store.id} period={period} />
        </Suspense>

        {/* Side by side once the page is 50rem wide; beside the assistant
            panel they stack, the funnel's labels no longer cut to « V. ». */}
        <div className="grid gap-xxl @[50rem]/analytics:grid-cols-3 @[50rem]/analytics:gap-[calc(var(--space-xxl)*1.5)]">
          {/* The strip's chosen tab names the curve, it needs no title. */}
          <div className="min-w-0 @[50rem]/analytics:col-span-2">
            <Suspense fallback={<Skeleton className="h-64 w-full corner-l sm:h-80" />}>
              <TrendChartSection storeId={store.id} period={period} />
            </Suspense>
          </div>

          <AnalyticsSection
            title={t("conversionFunnel")}
            description={t("conversionFunnelDescription")}
          >
            <Suspense fallback={<FunnelSkeleton />}>
              <FunnelSection storeId={store.id} period={period} />
            </Suspense>
          </AnalyticsSection>
        </div>

        <div className="grid gap-xxl @[50rem]/analytics:grid-cols-3 @[50rem]/analytics:gap-[calc(var(--space-xxl)*1.5)]">
          <AnalyticsSection
            title={t("topProducts")}
            description={t("topProductsDescription")}
            className="@[50rem]/analytics:col-span-2"
          >
            <Suspense fallback={<TopProductsSkeleton />}>
              <TopProductsByViewsSection storeId={store.id} period={period} />
            </Suspense>
          </AnalyticsSection>

          <AnalyticsSection title={t("devices")} description={t("devicesDescription")}>
            <Suspense fallback={<DevicesSkeleton />}>
              <DeviceSection storeId={store.id} period={period} />
            </Suspense>
          </AnalyticsSection>
        </div>
      </div>
    </MetricSelectionProvider>
  );
}
