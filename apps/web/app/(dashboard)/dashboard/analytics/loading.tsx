"use client";

import { usePathname } from "next/navigation";

import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";

import { StatsGridSkeleton } from "./stats-grid";

/** A section card's header (icon, title, description) above its content. */
const SectionSkeleton = ({ className, bodyClassName }: { className?: string; bodyClassName: string }) => (
  <Card className={className}>
    <CardHeader className="flex flex-row items-center gap-l">
      <Skeleton className="size-9 shrink-0 corner-m" />
      <div className="min-w-0 flex-1 space-y-s">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-56 max-w-full" />
      </div>
    </CardHeader>
    <CardContent>
      <Skeleton className={bodyClassName} />
    </CardContent>
  </Card>
);

/**
 * Shown under the analytics header (title and period stay put, they belong
 * to the layout) while Ventes or Trafic is opened: each in its own shape. A
 * period change keeps the page in place instead (see the period filter).
 */
const AnalyticsLoading = () => {
  const pathname = usePathname();

  if (pathname.includes("/analytics/traffic")) {
    return (
      <div className="space-y-xl sm:space-y-xxl">
        <StatsGridSkeleton />
        <div className="grid gap-xl lg:grid-cols-3">
          <SectionSkeleton className="lg:col-span-2" bodyClassName="h-64 w-full rounded-xl sm:h-80" />
          <SectionSkeleton bodyClassName="h-64 w-full rounded-xl" />
        </div>
        <div className="grid gap-xl lg:grid-cols-3">
          <SectionSkeleton className="lg:col-span-2" bodyClassName="h-56 w-full rounded-xl" />
          <SectionSkeleton bodyClassName="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-xl sm:space-y-xxl">
      <div className="grid gap-xl sm:gap-xxl xl:grid-cols-3">
        <SectionSkeleton className="xl:col-span-2" bodyClassName="h-80 w-full rounded-xl sm:h-96" />
        <SectionSkeleton bodyClassName="h-40 w-full rounded-xl" />
      </div>
      <Card>
        <div className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {["stat-1", "stat-2", "stat-3"].map((stat) => (
            <div key={stat} className="flex flex-col gap-s p-xl sm:p-xxl">
              <Skeleton className="h-4 w-28 sm:h-5" />
              <Skeleton className="h-7 w-24 corner-s sm:h-8" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
      </Card>
      <SectionSkeleton bodyClassName="h-24 w-full rounded-xl" />
      <SectionSkeleton bodyClassName="h-56 w-full rounded-xl" />
    </div>
  );
};

export default AnalyticsLoading;
