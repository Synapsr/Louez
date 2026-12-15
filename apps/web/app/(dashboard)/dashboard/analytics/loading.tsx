"use client";

import { Skeleton } from "@louez/ui";

import { MetricStripSkeleton } from "./metric-strip";

/** A section's title and description above its content, straight on the page. */
const SectionSkeleton = ({
  className,
  bodyClassName,
}: {
  className?: string;
  bodyClassName: string;
}) => (
  <div className={className}>
    <div className="mb-l space-y-xs">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-3 w-64 max-w-full" />
    </div>
    <Skeleton className={bodyClassName} />
  </div>
);

/**
 * Shown under the analytics header (title and period stay put, they belong
 * to the layout) while a page of the section opens: the strip, the curve
 * with its side block, then a ranking, the pages' common shape. A period
 * change keeps the page in place instead (see the period filter).
 */
const AnalyticsLoading = () => (
  <div className="flex flex-col gap-xxl sm:gap-[calc(var(--space-xxl)*1.5)]">
    <MetricStripSkeleton />
    <div className="grid gap-xxl @4xl/analytics:grid-cols-3 @4xl/analytics:gap-[calc(var(--space-xxl)*1.5)]">
      <SectionSkeleton
        className="@4xl/analytics:col-span-2"
        bodyClassName="h-64 w-full corner-l sm:h-72"
      />
      <SectionSkeleton bodyClassName="h-40 w-full corner-l" />
    </div>
    <SectionSkeleton bodyClassName="h-56 w-full corner-l" />
  </div>
);

export default AnalyticsLoading;
