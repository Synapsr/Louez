import { Suspense } from "react";

import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { Skeleton } from "@louez/ui";
import {
  CartSolidIcon,
  ChartColumnIcon,
  EyeIcon,
  MonitorIcon,
  ParticipantsSolidIcon,
  ProductSolidIcon,
  TrendingUpSolidIcon,
} from "@louez/ui/icons";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { DashboardStatCard } from "@/components/dashboard/shared/dashboard-stat-card";

import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getCurrentStore } from "@/lib/store-context";

import { DeviceBreakdown } from "../device-breakdown";
import { FunnelChart, type FunnelStep } from "../funnel-chart";
import { parsePeriod, type Period } from "../period";
import {
  createAnalyticsNumberFormat,
  STATS_GRID_CLASS_NAME,
  StatsGridSkeleton,
} from "../stats-grid";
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

  return (
    <div className={STATS_GRID_CLASS_NAME}>
      <DashboardStatCard
        title={t("visitors")}
        value={formatCount(Number(stats.visitors))}
        icon={ParticipantsSolidIcon}
        accent="progress"
        trend={stats.visitorsChange}
        subtitle={t("vsPreviousPeriod")}
      />
      <DashboardStatCard
        title={t("productViews")}
        value={formatCount(Number(stats.productViews))}
        icon={EyeIcon}
        accent="submitted"
        trend={stats.viewsChange}
        subtitle={t("vsPreviousPeriod")}
      />
      <DashboardStatCard
        title={t("conversionRate")}
        value={formatRate(Number(stats.conversionRate) / 100)}
        icon={TrendingUpSolidIcon}
        accent="success"
        trend={stats.conversionRateChange}
        subtitle={t("vsPreviousPeriod")}
      />
      <DashboardStatCard
        title={t("conversions")}
        value={formatCount(Number(stats.conversions))}
        icon={CartSolidIcon}
        accent="pending"
        trend={stats.conversionsChange}
        subtitle={t("vsPreviousPeriod")}
      />
    </div>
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
    <div className="divide-border/60 -mt-xs divide-y">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="py-l">
          <div className="flex items-center gap-l">
            <Skeleton className="size-6 shrink-0 corner-full" />
            <Skeleton className="h-4 w-40 max-w-[50%]" />
            <Skeleton className="ms-auto h-4 w-28" />
          </div>
          <Skeleton className="ms-[calc(var(--space-xxl)*1.5)] mt-m h-1 corner-full" />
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
    <div className="space-y-xl sm:space-y-xxl">
      <Suspense fallback={<StatsGridSkeleton />}>
        <TrafficStatsSection storeId={store.id} period={period} />
      </Suspense>

      {/* Three columns once the page is 50rem wide (`lg` with the sidebar
          folded); beside the assistant panel they stack, the funnel's labels
          no longer cut to « V. ». */}
      <div className="grid gap-xl @[50rem]/analytics:grid-cols-3">
        <DashboardSectionCard
          title={t("trafficTrend")}
          description={t("trafficTrendDescription")}
          icon={ChartColumnIcon}
          accent="progress"
          className="@[50rem]/analytics:col-span-2"
        >
          <Suspense fallback={<Skeleton className="h-64 w-full corner-l sm:h-80" />}>
            <TrendChartSection storeId={store.id} period={period} />
          </Suspense>
        </DashboardSectionCard>

        <DashboardSectionCard
          title={t("conversionFunnel")}
          description={t("conversionFunnelDescription")}
          icon={CartSolidIcon}
          accent="submitted"
        >
          <Suspense fallback={<FunnelSkeleton />}>
            <FunnelSection storeId={store.id} period={period} />
          </Suspense>
        </DashboardSectionCard>
      </div>

      <div className="grid gap-xl @[50rem]/analytics:grid-cols-3">
        <DashboardSectionCard
          title={t("topProducts")}
          description={t("topProductsDescription")}
          icon={ProductSolidIcon}
          accent="success"
          className="@[50rem]/analytics:col-span-2"
        >
          <Suspense fallback={<TopProductsSkeleton />}>
            <TopProductsByViewsSection storeId={store.id} period={period} />
          </Suspense>
        </DashboardSectionCard>

        <DashboardSectionCard
          title={t("devices")}
          description={t("devicesDescription")}
          icon={MonitorIcon}
          accent="neutral"
        >
          <Suspense fallback={<DevicesSkeleton />}>
            <DeviceSection storeId={store.id} period={period} />
          </Suspense>
        </DashboardSectionCard>
      </div>
    </div>
  );
}
