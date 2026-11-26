import { Card, CardContent, Skeleton } from '@louez/ui'

// Mirrors the list view as it lands (reservations-page-content.tsx): the
// heading with the view switcher, the status tabs, the search and filters
// row, then cards — so nothing jumps when the page replaces it.
export default function ReservationsLoading() {
  return (
    <div aria-busy="true" className="space-y-6">
      {/* Heading: title on the left (dropped on mobile), actions on the right */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="hidden space-y-1 sm:block">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <Skeleton className="h-9 w-28 sm:w-72" />
          <div className="flex-1 sm:hidden" />
          <Skeleton className="size-9" />
          <Skeleton className="h-9 w-9 xl:w-44" />
        </div>
      </div>

      <div className="space-y-4">
        {/* Status tabs */}
        <div className="flex h-[45px] items-center gap-6 overflow-hidden border-b sm:h-[41px]">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-20 shrink-0" />
          ))}
        </div>

        {/* Search + period + payment method + display toggle */}
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-9 w-full max-w-sm sm:flex-1" />
          <Skeleton className="h-9 w-full sm:w-45" />
          <Skeleton className="h-9 w-full sm:w-48" />
          <Skeleton className="hidden h-9 w-20 sm:block" />
        </div>
      </div>

      {/* Cards */}
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} className="border-l-4">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-5 w-24 rounded-full" />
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
