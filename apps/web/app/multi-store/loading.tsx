import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { AggregateStatsSkeleton, ChartSkeleton, TableSkeleton } from "./_components/skeletons";

/** Same stacked layout as the page (title, period, cards, table, chart). */
export default function MultiStoreLoading() {
  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* Header */}
      <div className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between sm:gap-xl">
        <PageHeaderSkeleton />
        <div className="flex items-center gap-m">
          <Skeleton className="hidden h-9 w-80 corner-m md:block" />
          <Skeleton className="h-10 flex-1 corner-l sm:w-[140px] sm:flex-none md:hidden" />
          <Skeleton className="size-10 shrink-0 corner-l" />
        </div>
      </div>

      <AggregateStatsSkeleton />
      <TableSkeleton />
      <ChartSkeleton />
    </div>
  );
}
