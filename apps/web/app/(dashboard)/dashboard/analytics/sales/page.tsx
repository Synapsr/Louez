import { cache, Suspense } from "react";

import { redirect } from "next/navigation";

import { Skeleton } from "@louez/ui";

import { RevenueHero } from "@/app/(dashboard)/dashboard/analytics/sales/revenue-hero";
import { RentalActivitySection } from "@/app/(dashboard)/dashboard/analytics/sales/rental-activity-section";
import { SalesAnalyticsContent } from "@/app/(dashboard)/dashboard/analytics/sales/sales-analytics-content";
import { SalesStatStripContent } from "@/app/(dashboard)/dashboard/analytics/sales/sales-stat-strip-content";
import { StatStrip } from "@/app/(dashboard)/dashboard/analytics/sales/stat-strip";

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

import { parsePeriod } from "../period";
import { RevenueChart } from "../revenue-chart";
import { TopProductsTable } from "../top-products-table";
import { PaymentMethodsBreakdown } from "./payment-methods-breakdown";
import { TopCustomersTable } from "./top-customers-table";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface SalesAnalyticsPageProps {
  searchParams: Promise<{ period?: string }>;
}

/**
 * The hero and the stat strip sit in two Suspense boundaries but read the same
 * receipts aggregate — `cache` keeps that a single round trip per request.
 */
const getPeriodPaymentStats = cache((store: SalesStore, window: SalesWindow) =>
  getSalesPaymentStats(store, window),
);

async function RevenueHeroSection({ store, window }: { store: SalesStore; window: SalesWindow }) {
  const { intl: formatLocale } = await getRequestFormatLocale();
  const stats = await getPeriodPaymentStats(store, window);
  return <RevenueHero stats={stats} window={window} currency={store.currency} formatLocale={formatLocale} />;
}

/** Amount, period line and payments line, at the hero's own heights. */
function RevenueHeroSkeleton() {
  return (
    <div className="space-y-1.5">
      <Skeleton className="h-8 w-44 rounded-md sm:h-9" />
      <Skeleton className="h-3 w-64 max-w-full" />
      <Skeleton className="h-4 w-56 max-w-full" />
    </div>
  );
}

function StatStripSkeleton() {
  return (
    <StatStrip>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="flex flex-col gap-1.5 p-4 sm:p-5">
          <Skeleton className="h-4 w-28 sm:h-5" />
          <Skeleton className="h-7 w-24 rounded-md sm:h-8" />
          <Skeleton className="h-3 w-32" />
        </div>
      ))}
    </StatStrip>
  );
}

/** The share bar and four method rows. */
function PaymentMethodsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-2.5 w-full rounded-full" />
      <div className="space-y-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Skeleton className="size-2.5 rounded-full" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Header row and ranked rows, separated by the same hairlines as the table. */
function RankingSkeleton() {
  return (
    <div className="divide-y">
      <div className="flex h-10 items-center gap-4 px-2">
        <Skeleton className="h-4 w-4" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="ml-auto h-4 w-16" />
      </div>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex h-12 items-center gap-4 px-2">
          <Skeleton className="size-5 rounded-md" />
          <Skeleton className="h-4 w-full max-w-56" />
          <Skeleton className="ml-auto h-4 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

async function SalesStatStrip({ store, window }: { store: SalesStore; window: SalesWindow }) {
  const { intl: formatLocale } = await getRequestFormatLocale();
  const [reservationStats, duration, payments] = await Promise.all([
    getPeriodReservationStats(store.id, window),
    getAverageRentalDuration(store.id, window),
    getPeriodPaymentStats(store, window),
  ]);

  return (
    <SalesStatStripContent
      reservationStats={reservationStats}
      duration={duration}
      totalRevenue={payments.totalRevenue}
      currency={store.currency}
      formatLocale={formatLocale}
    />
  );
}

function RentalActivitySkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-4 w-full max-w-64" />
        <Skeleton className="h-2.5 w-full rounded-full" />
        <Skeleton className="h-3 w-40" />
      </div>
      <div className="border-t pt-5">
        <Skeleton className="h-9 w-full max-w-72" />
      </div>
    </div>
  );
}

async function RentalActivityData({
  store,
  window,
}: {
  store: SalesStore;
  window: SalesWindow;
}) {
  const { intl: formatLocale } = await getRequestFormatLocale();
  const [occupancy, upcoming] = await Promise.all([
    getOccupancyStats(store.id, window),
    getUpcomingRevenue(store, window.end),
  ]);

  return (
    <RentalActivitySection
      occupancy={occupancy}
      upcoming={upcoming}
      currency={store.currency}
      formatLocale={formatLocale}
    />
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
      revenueHero={
        <Suspense fallback={<RevenueHeroSkeleton />}>
          <RevenueHeroSection store={sales} window={window} />
        </Suspense>
      }
      revenueChart={
        <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl sm:h-72" />}>
          <RevenueChartSection store={sales} window={window} />
        </Suspense>
      }
      paymentMethods={
        <Suspense fallback={<PaymentMethodsSkeleton />}>
          <PaymentMethodsSection store={sales} window={window} />
        </Suspense>
      }
      stats={
        <Suspense fallback={<StatStripSkeleton />}>
          <SalesStatStrip store={sales} window={window} />
        </Suspense>
      }
      rentalActivity={
        <Suspense fallback={<RentalActivitySkeleton />}>
          <RentalActivityData store={sales} window={window} />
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
