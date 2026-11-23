import { Skeleton } from '@louez/ui'

import { AggregateStatsSkeleton, ChartSkeleton, TableSkeleton } from './_components/skeletons'

/** Same stacked layout as the page (title, period, cards, table, chart). */
export default function MultiStoreLoading() {
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48 sm:h-8" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="hidden h-9 w-80 rounded-lg md:block" />
          <Skeleton className="h-10 flex-1 rounded-[10px] sm:w-[140px] sm:flex-none md:hidden" />
          <Skeleton className="size-10 shrink-0 rounded-[10px]" />
        </div>
      </div>

      <AggregateStatsSkeleton />
      <TableSkeleton />
      <ChartSkeleton />
    </div>
  )
}
