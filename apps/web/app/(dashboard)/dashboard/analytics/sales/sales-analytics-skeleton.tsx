import { Skeleton } from "@louez/ui";

import { MetricStripSkeleton } from "../metric-strip";
import { SalesAnalyticsContent } from "./sales-analytics-content";

/** The figures, then the period's bounds under them (`SalesMetricStrip`). */
export const SalesMetricsSkeleton = () => (
  <div className="flex flex-col gap-s">
    <MetricStripSkeleton />
    <div className="flex h-5 items-center">
      <Skeleton className="h-3 w-72 max-w-full" />
    </div>
  </div>
);

/** The receipts' curve. */
export const RevenueChartSkeleton = () => <Skeleton className="h-64 w-full corner-l sm:h-72" />;

/** The share bar and the method rows. */
export const PaymentMethodsSkeleton = () => (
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

export const SideFactsSkeleton = () => (
  <div className="divide-y edge-t-s">
    {Array.from({ length: 2 }, (_, index) => (
      <div key={index} className="flex items-center justify-between gap-l py-m">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-16" />
      </div>
    ))}
  </div>
);

/** Header row and ranked rows, separated by the same hairlines as the table. */
export const RankingSkeleton = () => (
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

/**
 * The sales page while it opens: the page's own layout and titles
 * (`SalesAnalyticsContent`), each section drawn by the same skeleton as its
 * `Suspense` in page.tsx, so the page's arrival changes nothing around them.
 */
export const SalesAnalyticsSkeleton = () => (
  <SalesAnalyticsContent
    metrics={<SalesMetricsSkeleton />}
    revenueChart={<RevenueChartSkeleton />}
    paymentMethods={<PaymentMethodsSkeleton />}
    sideFacts={<SideFactsSkeleton />}
    topProducts={<RankingSkeleton />}
    topCustomers={<RankingSkeleton />}
  />
);
