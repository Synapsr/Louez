import { Skeleton } from "@louez/ui";

import { MetricStripSkeleton } from "../metric-strip";
import { TrendChartSkeleton } from "../traffic/traffic-analytics-skeleton";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * The AI assistants' visits while they load (page.tsx): the strip, the curve
 * with the table of assistants beside it, then the folded note.
 */
export default function AiAnalyticsLoading() {
  return (
    <div className="@container/ai-traffic flex flex-col gap-xxl sm:gap-[calc(var(--space-xxl)*1.5)]">
      <MetricStripSkeleton />

      <div className="grid gap-xxl @5xl/ai-traffic:grid-cols-3 @5xl/ai-traffic:gap-[calc(var(--space-xxl)*1.5)]">
        <div className="min-w-0 @5xl/ai-traffic:col-span-2">
          <TrendChartSkeleton />
        </div>

        <section className="flex min-w-0 flex-col gap-l">
          <Skeleton className="h-5 w-40" />
          <div className="divide-y">
            {range(4).map((row) => (
              <div key={row} className="flex h-12 items-center gap-xl px-m">
                <Skeleton className="size-5 corner-full" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="ml-auto h-4 w-10" />
              </div>
            ))}
          </div>
          <Skeleton className="h-9 w-40 corner-full" />
        </section>
      </div>

      <Skeleton className="h-5 w-56" />
    </div>
  );
}
