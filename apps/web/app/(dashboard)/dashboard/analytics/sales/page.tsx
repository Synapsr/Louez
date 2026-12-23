import { cache, Suspense } from "react";

import { redirect } from "next/navigation";

import { SalesAnalyticsContent } from "@/app/(dashboard)/dashboard/analytics/sales/sales-analytics-content";

import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getCurrentStore } from "@/lib/store-context";
import { formatStoreDate } from "@/lib/utils/store-date";

import {
  getAverageRentalDuration,
  getOccupancyStats,
  getPeriodReservationStats,
  getRevenueByPaymentMethod,
  getRevenueTimeSeries,
  getSalesPaymentStats,
  getTopCustomersByRevenue,
  getTopProductsByRevenue,
  getUpcomingRevenue,
  salesStore,
  type SalesStore,
} from "@louez/api/services/sales-analytics";
import { getSalesWindow, type SalesWindow } from "@louez/api/services/sales-window";

import { parsePeriod } from "../period";
import { RevenueChart } from "../revenue-chart";
import { TopProductsTable } from "../top-products-table";
import { PaymentMethodsBreakdown } from "./payment-methods-breakdown";
import {
  PaymentMethodsSkeleton,
  RankingSkeleton,
  RevenueChartSkeleton,
  SalesMetricsSkeleton,
  SideFactsSkeleton,
} from "./sales-analytics-skeleton";
import { type SalesFigures, SalesMetricStrip, SalesSideFacts } from "./sales-figures";
import { TopCustomersTable } from "./top-customers-table";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface SalesAnalyticsPageProps {
  searchParams: Promise<{ period?: string }>;
}

/**
 * The strip and the facts beside the curve sit in two Suspense boundaries
 * but read the same figures — `cache` keeps that one round trip per request.
 */
const getSalesFigures = cache(
  async (store: SalesStore, window: SalesWindow): Promise<SalesFigures> => {
    const [payments, reservationStats, duration, occupancy, upcoming] = await Promise.all([
      getSalesPaymentStats(store, window),
      getPeriodReservationStats(store.id, window),
      getAverageRentalDuration(store.id, window),
      getOccupancyStats(store.id, window),
      getUpcomingRevenue(store, window.end),
    ]);
    return { payments, reservationStats, duration, occupancy, upcoming };
  },
);

async function SalesMetrics({ store, window }: { store: SalesStore; window: SalesWindow }) {
  const [{ intl: formatLocale }, figures] = await Promise.all([
    getRequestFormatLocale(),
    getSalesFigures(store, window),
  ]);
  return (
    <SalesMetricStrip
      figures={figures}
      currency={store.currency}
      formatLocale={formatLocale}
      window={window}
    />
  );
}

async function SalesSide({ store, window }: { store: SalesStore; window: SalesWindow }) {
  const [{ intl: formatLocale }, figures] = await Promise.all([
    getRequestFormatLocale(),
    getSalesFigures(store, window),
  ]);
  return <SalesSideFacts figures={figures} currency={store.currency} formatLocale={formatLocale} />;
}

async function RevenueChartSection({ store, window }: { store: SalesStore; window: SalesWindow }) {
  const { intl: formatLocale } = await getRequestFormatLocale();
  const buckets = await getRevenueTimeSeries(store, window);
  const data = buckets.map((bucket) => ({
    label: formatStoreDate(
      bucket.start,
      window.timezone,
      window.granularity === "month" ? "MMM yyyy" : "d MMM",
      formatLocale,
    ),
    revenue: bucket.revenue,
    payments: bucket.payments,
  }));
  return <RevenueChart data={data} currency={store.currency} />;
}

async function PaymentMethodsSection({
  store,
  window,
}: {
  store: SalesStore;
  window: SalesWindow;
}) {
  const data = await getRevenueByPaymentMethod(store, window);
  return <PaymentMethodsBreakdown data={data} currency={store.currency} />;
}

async function TopProductsByRevenueSection({
  store,
  window,
}: {
  store: SalesStore;
  window: SalesWindow;
}) {
  const {
    products,
    catalogRevenue,
    totalRevenue,
    nonCatalogRevenue,
    unallocatedRevenue,
    productCount,
  } = await getTopProductsByRevenue(store, window);

  return (
    <TopProductsTable
      products={products}
      catalogRevenue={catalogRevenue}
      totalRevenue={totalRevenue}
      nonCatalogRevenue={nonCatalogRevenue}
      unallocatedRevenue={unallocatedRevenue}
      productCount={productCount}
      currency={store.currency}
    />
  );
}

async function TopCustomersByRevenueSection({
  store,
  window,
}: {
  store: SalesStore;
  window: SalesWindow;
}) {
  const customers = await getTopCustomersByRevenue(store, window);
  return <TopCustomersTable customers={customers} currency={store.currency} />;
}

export default async function SalesAnalyticsPage({ searchParams }: SalesAnalyticsPageProps) {
  const store = await getCurrentStore();
  const { period: periodParam } = await searchParams;
  const period = parsePeriod(periodParam);

  if (!store) {
    redirect("/onboarding");
  }

  const window = getSalesWindow(period, new Date(), store.settings?.timezone || "UTC");
  const sales = salesStore(store);

  return (
    <SalesAnalyticsContent
      metrics={
        <Suspense fallback={<SalesMetricsSkeleton />}>
          <SalesMetrics store={sales} window={window} />
        </Suspense>
      }
      revenueChart={
        <Suspense fallback={<RevenueChartSkeleton />}>
          <RevenueChartSection store={sales} window={window} />
        </Suspense>
      }
      paymentMethods={
        <Suspense fallback={<PaymentMethodsSkeleton />}>
          <PaymentMethodsSection store={sales} window={window} />
        </Suspense>
      }
      sideFacts={
        <Suspense fallback={<SideFactsSkeleton />}>
          <SalesSide store={sales} window={window} />
        </Suspense>
      }
      topProducts={
        <Suspense fallback={<RankingSkeleton />}>
          <TopProductsByRevenueSection store={sales} window={window} />
        </Suspense>
      }
      topCustomers={
        <Suspense fallback={<RankingSkeleton />}>
          <TopCustomersByRevenueSection store={sales} window={window} />
        </Suspense>
      }
    />
  );
}
