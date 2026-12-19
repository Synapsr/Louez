import { Skeleton } from "@louez/ui";

import { MetricStripSkeleton } from "../metric-strip";
import { TrafficAnalyticsContent } from "./traffic-analytics-content";

// The Suspense fallbacks of page.tsx, drawn in the shape of the blocks they stand for.

/** The visits' curve. */
export const TrendChartSkeleton = () => <Skeleton className="h-64 w-full corner-l sm:h-80" />;

export const FunnelSkeleton = () => (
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

export const TopProductsSkeleton = () => (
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

export const DevicesSkeleton = () => (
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

/**
 * The traffic page while it opens: the page's own layout and titles
 * (`TrafficAnalyticsContent`), each section drawn by the same skeleton as its
 * `Suspense` in page.tsx.
 */
export const TrafficAnalyticsSkeleton = () => (
  <TrafficAnalyticsContent
    metrics={<MetricStripSkeleton />}
    trendChart={<TrendChartSkeleton />}
    funnel={<FunnelSkeleton />}
    topProducts={<TopProductsSkeleton />}
    devices={<DevicesSkeleton />}
  />
);
