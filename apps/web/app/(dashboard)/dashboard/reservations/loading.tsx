import { Card, CardContent, Skeleton } from '@louez/ui'
import { PageHeaderSkeleton } from '@louez/ui/components/page-header'

// Mirrors the list view as it lands (reservations-page-content.tsx): the
// heading with the view switcher, the status tabs, the search and filters
// row, then cards — so nothing jumps when the page replaces it.
export default function ReservationsLoading() {
  return (
    <div aria-busy="true" className="space-y-xxl">
      {/* Heading: title on the left (dropped on mobile), actions on the right */}
      <div className="flex flex-col gap-xl sm:flex-row sm:items-center sm:justify-between">
        <PageHeaderSkeleton className="hidden sm:flex" />
        <div className="flex items-center gap-xs sm:gap-m">
          <Skeleton className="h-9 w-28 sm:w-72" />
          <div className="flex-1 sm:hidden" />
          <Skeleton className="size-9" />
          <Skeleton className="h-9 w-9 xl:w-44" />
        </div>
      </div>

      <div className="space-y-xl">
        {/* Status tabs */}
        <div className="flex h-[45px] items-center gap-xxl overflow-hidden edge-b-s sm:h-[41px]">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-20 shrink-0" />
          ))}
        </div>

        {/* Search + period + payment method + display toggle */}
        <div className="flex flex-col items-stretch gap-l sm:flex-row sm:items-center">
          <Skeleton className="h-9 w-full max-w-sm sm:flex-1" />
          <Skeleton className="h-9 w-full sm:w-45" />
          <Skeleton className="h-9 w-full sm:w-48" />
          <Skeleton className="hidden h-9 w-20 sm:block" />
        </div>
      </div>

      {/* Cards */}
      <div className="space-y-l">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} className="edge-l-l">
            <CardContent className="p-xl">
              <div className="flex items-start justify-between gap-xl">
                <div className="min-w-0 flex-1 space-y-m">
                  <div className="flex items-center gap-l">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-5 w-24 corner-full" />
                  </div>
                  <Skeleton className="h-4 w-64 max-w-full" />
                  <Skeleton className="h-4 w-48 max-w-full" />
                </div>
                <Skeleton className="h-6 w-20" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
