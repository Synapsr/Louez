import { cache, Suspense } from "react";

import { redirect } from "next/navigation";

import { Skeleton } from "@louez/ui";

import { SalesAnalyticsContent } from "@/app/(dashboard)/dashboard/analytics/sales/sales-analytics-content";

import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getCurrentStore } from "@/lib/store-context";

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
import { formatInTimeZone } from "date-fns-tz";

import { MetricStripSkeleton } from "../metric-strip";
import { parsePeriod } from "../period";
import { RevenueChart } from "../revenue-chart";
import { TopProductsTable } from "../top-products-table";
import { PaymentMethodsBreakdown } from "./payment-methods-breakdown";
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

/** The share bar and the method rows. */
function PaymentMethodsSkeleton() {
  return (
    <div className="space-y-xl">
      <Skeleton className="h-2.5 w-full corner-full" />
      <div className="space-y-m">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-l">
            <div className="flex items-center gap-m">
              <Skeleton className="size-2.5 corner-full" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SideFactsSkeleton() {
  return (
    <div className="divide-y edge-t-s">
      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-l py-m">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Header row and ranked rows, separated by the same hairlines as the table. */
function RankingSkeleton() {
  return (
    <div className="divide-y">
      <div className="flex h-10 items-center gap-xl px-m">
        <Skeleton className="h-4 w-4" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="ml-auto h-4 w-16" />
      </div>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex h-12 items-center gap-xl px-m">
          <Skeleton className="size-5 corner-s" />
          <Skeleton className="h-4 w-full max-w-56" />
          <Skeleton className="ml-auto h-4 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

async function RevenueChartSection({ store, window }: { store: SalesStore; window: SalesWindow }) {
  const { dateFns } = await getRequestFormatLocale();
  const buckets = await getRevenueTimeSeries(store, window);
  const data = buckets.map((bucket) => ({
    label: formatInTimeZone(
      bucket.start,
      window.timezone,
      window.granularity === "month" ? "MMM yyyy" : "d MMM",
      { locale: dateFns },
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
        <Suspense fallback={<MetricStripSkeleton />}>
          <SalesMetrics store={sales} window={window} />
        </Suspense>
      }
      revenueChart={
        <Suspense fallback={<Skeleton className="h-64 w-full corner-l sm:h-72" />}>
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
