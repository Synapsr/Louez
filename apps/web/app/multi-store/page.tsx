import { Suspense } from "react";
import { getTranslations } from "next-intl/server";

import { getUserStores } from "@/lib/store-context";
import { isCurrentUserPlatformAdmin } from "@/lib/platform-admin";
import { getMultiStoreDashboardAccess } from "@/lib/dashboard/multi-store-access";
import { ExtraFeatureBadge } from "@/components/dashboard/extra-feature-badge";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { MultiStoreLocked } from "./_components/multi-store-locked";
import { MultiStorePageShell } from "./_components/multi-store-page-shell";
import { AggregateStatsSkeleton, ChartSkeleton, TableSkeleton } from "./_components/skeletons";

import {
  getMultiStoreMetrics,
  getStorePerformance,
  getStoresApproachingLimits,
  getMultiStoreRevenueTrend,
  type Period,
} from "@/lib/dashboard/multi-store-metrics";

import {
  AggregateStats,
  StoresTable,
  PlanLimitsAlert,
  StoresRevenueChart,
  MultiStorePeriodFilter,
} from "./_components";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface MultiStorePageProps {
  searchParams: Promise<{
    period?: string;
  }>;
}

async function AggregateStatsSection({ storeIds, period }: { storeIds: string[]; period: Period }) {
  const t = await getTranslations("dashboard.multiStore");
  const tAnalytics = await getTranslations("dashboard.analytics");
  const metrics = await getMultiStoreMetrics(storeIds, period);

  return (
    <AggregateStats
      metrics={metrics}
      translations={{
        totalRevenue: t("stats.totalRevenue"),
        reservations: t("stats.reservations"),
        pending: t("stats.pending"),
        customers: t("stats.customers"),
        newCustomers: t("stats.newCustomers"),
      }}
      vsPreviousPeriod={tAnalytics("vsPreviousPeriod")}
    />
  );
}

async function PlanLimitsSection({ storeIds }: { storeIds: string[] }) {
  const t = await getTranslations("dashboard.multiStore");
  const limits = await getStoresApproachingLimits(storeIds, 80);

  if (limits.length === 0) {
    return null;
  }

  return (
    <PlanLimitsAlert
      limits={limits}
      translations={{
        title: t("limits.title"),
        description: t("limits.description", { count: limits.length }),
        products: t("limits.products"),
        reservationsPerMonth: t("limits.reservations"),
        customers: t("limits.customers"),
        upgrade: t("limits.upgrade"),
      }}
    />
  );
}

async function StoresTableSection({ storeIds, period }: { storeIds: string[]; period: Period }) {
  const t = await getTranslations("dashboard.multiStore");
  const [performance, limits] = await Promise.all([
    getStorePerformance(storeIds, period),
    getStoresApproachingLimits(storeIds, 80),
  ]);

  const limitsMap = limits.reduce(
    (acc, limit) => {
      acc[limit.storeId] = true;
      return acc;
    },
    {} as Record<string, boolean>,
  );

  return (
    <StoresTable
      stores={performance}
      translations={{
        title: t("table.title"),
        store: t("table.store"),
        plan: t("table.plan"),
        revenue: t("table.revenue"),
        change: t("table.change"),
        reservations: t("table.reservations"),
        pending: t("stats.pending"),
        customers: t("table.customers"),
        goToStore: t("table.goToStore"),
      }}
      limitsMap={limitsMap}
    />
  );
}

async function RevenueChartSection({ storeIds, period }: { storeIds: string[]; period: Period }) {
  const t = await getTranslations("dashboard.multiStore");
  const tEmpty = await getTranslations("dashboard.multiStore.empty");
  const { dateFns } = await getRequestFormatLocale();
  const { data, storeNames, storeCurrencies } = await getMultiStoreRevenueTrend(
    storeIds,
    period,
    dateFns,
  );

  return (
    <StoresRevenueChart
      data={data}
      storeNames={storeNames}
      storeCurrencies={storeCurrencies}
      translations={{
        title: t("chart.title"),
        description: t("chart.description"),
      }}
      emptyMessage={tEmpty("description")}
    />
  );
}

export default async function MultiStorePage({ searchParams }: MultiStorePageProps) {
  const [stores, isPlatformAdmin, params, t] = await Promise.all([
    getUserStores(),
    isCurrentUserPlatformAdmin(),
    searchParams,
    getTranslations("dashboard.multiStore"),
  ]);
  const access = await getMultiStoreDashboardAccess(stores, isPlatformAdmin);

  if (!access) {
    return (
      <MultiStorePageShell
        title={t("title")}
        description={t("description", { count: stores.length })}
      >
        <MultiStoreLocked
          title={t("locked.title")}
          description={t("locked.description")}
          inAppDescription={t("locked.descriptionInApp")}
          upgradeLabel={t("locked.upgrade")}
          backLabel={t("locked.backToStore")}
        />
      </MultiStorePageShell>
    );
  }

  const storeIds = stores.map((s) => s.id);
  const period = (params.period as Period) || "30d";

  return (
    <MultiStorePageShell
      title={t("title")}
      description={t("description", { count: stores.length })}
      titleBadge={access === "extra" ? <ExtraFeatureBadge /> : undefined}
      periodFilter={<MultiStorePeriodFilter />}
    >
      {/* Aggregate Stats */}
      <Suspense fallback={<AggregateStatsSkeleton />}>
        <AggregateStatsSection storeIds={storeIds} period={period} />
      </Suspense>

      {/* Plan Limits Alert */}
      <Suspense fallback={null}>
        <PlanLimitsSection storeIds={storeIds} />
      </Suspense>

      {/* Stores Table */}
      <Suspense fallback={<TableSkeleton />}>
        <StoresTableSection storeIds={storeIds} period={period} />
      </Suspense>

      {/* Revenue Chart */}
      <Suspense fallback={<ChartSkeleton />}>
        <RevenueChartSection storeIds={storeIds} period={period} />
      </Suspense>
    </MultiStorePageShell>
  );
}
