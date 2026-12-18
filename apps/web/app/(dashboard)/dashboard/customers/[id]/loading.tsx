import { Skeleton } from "@louez/ui";
import { cn } from "@louez/utils";

import { FiguresSkeleton } from "@/components/dashboard/shared/page-skeletons";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** A field of the record: its label over its input. */
const FieldSkeleton = ({ className }: { className?: string }) => (
  <div className={cn("space-y-m", className)}>
    <Skeleton className="h-4 w-20" />
    <Skeleton className="h-9 w-full corner-full" />
  </div>
);

/**
 * The customer as they open (customer-detail-view.tsx): the way back, the
 * avatar, the name over the contact and the date they came, the new
 * reservation button and the menu; the figures across the page; then the
 * record's fields on the left, the notes and the history on the right.
 */
export default function CustomerDetailLoading() {
  return (
    <div aria-busy="true" className="space-y-xl sm:space-y-xxl">
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-start gap-x-l gap-y-l sm:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] sm:gap-y-xs">
        <Skeleton className="-ml-m size-9 pointer-coarse:size-11 sm:row-span-3" />
        <Skeleton className="size-11 corner-full sm:row-span-3" />
        <Skeleton className="col-start-3 row-start-1 h-7 w-48 max-w-full sm:h-8" />
        <div className="col-span-4 col-start-1 row-start-2 flex flex-wrap gap-x-xl gap-y-m sm:col-span-1 sm:col-start-3">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="col-span-4 col-start-1 row-start-3 h-4 w-40 sm:col-span-1 sm:col-start-3" />
        <Skeleton className="col-span-4 col-start-1 row-start-4 h-9 w-full corner-full sm:col-span-1 sm:col-start-4 sm:row-start-1 sm:w-40" />
        <Skeleton className="col-start-4 row-start-1 size-9 pointer-coarse:size-11 sm:col-start-5" />
      </div>

      <div className="@container/detail flex flex-col gap-xxl">
        <div className="edge-b-s border-border pb-xxl">
          <FiguresSkeleton className="grid-cols-2 gap-x-xl gap-y-xl sm:grid-cols-4" />
        </div>

        <div className="flex flex-col gap-xxl @min-[64rem]/detail:grid @min-[64rem]/detail:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] @min-[64rem]/detail:items-start @min-[64rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
          {/* The record */}
          <section className="space-y-l">
            <Skeleton className="h-5 w-20" />
            <div className="grid gap-x-l gap-y-xl sm:grid-cols-2">
              {range(4).map((field) => (
                <FieldSkeleton key={field} />
              ))}
              <FieldSkeleton className="sm:col-span-2" />
            </div>
            <div className="grid gap-x-l gap-y-xl sm:grid-cols-3">
              {range(3).map((field) => (
                <FieldSkeleton key={field} />
              ))}
            </div>
          </section>

          {/* The notes, then the history */}
          <div className="flex min-w-0 flex-col gap-xxl">
            <section className="space-y-l">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-18 w-full corner-l" />
            </section>
            <section className="space-y-l edge-t-s border-border pt-xxl">
              <Skeleton className="h-5 w-40" />
              {range(3).map((row) => (
                <div key={row} className="flex items-center justify-between gap-xl py-s">
                  <div className="min-w-0 flex-1 space-y-s">
                    <Skeleton className="h-4 w-48 max-w-full" />
                    <Skeleton className="h-3.5 w-32" />
                  </div>
                  <Skeleton className="h-4 w-16 shrink-0" />
                </div>
              ))}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
