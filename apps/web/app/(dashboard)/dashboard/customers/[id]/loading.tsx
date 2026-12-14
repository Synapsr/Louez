import { Skeleton } from '@louez/ui'

/**
 * The customer's own outline while it loads: back, avatar, name and contact
 * with the header's buttons; notes and history on the left, the summary over
 * the record on the right. Without it, the list's skeleton showed on the way
 * to a customer.
 */
export default function CustomerDetailLoading() {
  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* Back, avatar, name and contact; the header's buttons */}
      <div className="flex items-start justify-between gap-xl">
        <div className="flex min-w-0 items-start gap-l">
          <Skeleton className="size-9 shrink-0 corner-m pointer-coarse:size-11" />
          <Skeleton className="size-11 shrink-0 corner-full" />
          <div className="min-w-0 space-y-m">
            <Skeleton className="h-8 w-48 max-w-full" />
            <div className="flex flex-wrap gap-x-xl gap-y-m">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-28" />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-m">
          <Skeleton className="hidden h-9 w-28 sm:block" />
          <Skeleton className="hidden h-9 w-40 sm:block" />
          <Skeleton className="size-9 pointer-coarse:size-11" />
        </div>
      </div>

      {/* The record's own layout: flat sections, a hairline between two of them. */}
      <div className="@container/detail">
        <div className="flex flex-col gap-xxl @min-[56rem]/detail:grid @min-[56rem]/detail:grid-cols-[minmax(0,1fr)_22rem] @min-[56rem]/detail:items-start @min-[56rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
          <div className="flex min-w-0 flex-col gap-xxl">
            {/* Notes */}
            <div className="space-y-l">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
            {/* Reservations */}
            <div className="space-y-l edge-t-s border-border pt-xxl">
              <Skeleton className="h-5 w-32" />
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-start justify-between gap-xl py-s">
                  <div className="min-w-0 flex-1 space-y-m">
                    <Skeleton className="h-5 w-56 max-w-full" />
                    <Skeleton className="h-4 w-36" />
                  </div>
                  <Skeleton className="h-5 w-20 shrink-0" />
                </div>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-xxl">
            {/* Summary */}
            <div className="grid grid-cols-2 gap-xl">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-m">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </div>
            {/* Record */}
            <div className="space-y-l edge-t-s border-border pt-xxl">
              <Skeleton className="h-5 w-28" />
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex justify-between gap-l">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-36 max-w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
