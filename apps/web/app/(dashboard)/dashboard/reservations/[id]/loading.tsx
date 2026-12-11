import { Card, CardContent, CardHeader, Skeleton } from '@louez/ui'
import { PageHeaderSkeleton } from '@louez/ui/components/page-header'

/**
 * The reservation's own outline while it loads: header with its badges, the
 * customer and items on the left, the action and payment cards on the right.
 * Without it, the list's skeleton showed on the way to a reservation.
 */
export default function ReservationDetailLoading() {
  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* Back, number and badges; the header's buttons */}
      <div className="flex items-start justify-between gap-xl">
        <div className="flex min-w-0 items-start gap-l">
          <Skeleton className="h-9 w-9 shrink-0 corner-m" />
          <div className="min-w-0 space-y-m">
            {/* The number, sized as the page title it stands for. */}
            <PageHeaderSkeleton description={false} />
            <div className="flex flex-wrap gap-m">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-28" />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-m">
          <Skeleton className="hidden h-9 w-36 sm:block" />
          <Skeleton className="hidden h-9 w-32 sm:block" />
          <Skeleton className="h-9 w-9" />
        </div>
      </div>

      <div className="grid gap-xl sm:gap-xxl lg:grid-cols-3">
        <div className="min-w-0 space-y-xl sm:space-y-xxl lg:col-span-2">
          {/* Customer */}
          <Card>
            <CardContent className="flex items-start gap-l">
              <Skeleton className="h-10 w-10 shrink-0 corner-full" />
              <div className="min-w-0 flex-1 space-y-m">
                <Skeleton className="h-5 w-48 max-w-full" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            </CardContent>
          </Card>

          {/* Items: period, then the lines */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-24" />
            </CardHeader>
            <CardContent className="space-y-xl">
              <Skeleton className="h-11 w-full corner-l" />
              <div className="divide-y">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="flex items-start justify-between gap-xl py-l">
                    <div className="min-w-0 flex-1 space-y-m">
                      <Skeleton className="h-5 w-64 max-w-full" />
                      <Skeleton className="h-4 w-24" />
                    </div>
                    <Skeleton className="h-5 w-20 shrink-0" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* History */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-28" />
            </CardHeader>
            <CardContent className="space-y-l">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-xl sm:space-y-xxl">
          {/* Next action */}
          <Card>
            <CardContent className="space-y-xl">
              <div className="flex items-center gap-l">
                <Skeleton className="h-10 w-10 shrink-0 corner-full" />
                <div className="min-w-0 flex-1 space-y-m">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-48 max-w-full" />
                </div>
              </div>
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>

          {/* Payments */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-28" />
            </CardHeader>
            <CardContent className="space-y-xl">
              <div className="space-y-m">
                <div className="flex justify-between gap-xl">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-28" />
                </div>
                <Skeleton className="h-2 w-full corner-full" />
              </div>
              <div className="flex justify-between gap-xl">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-24" />
              </div>
            </CardContent>
          </Card>

          {/* Invoices */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-36" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-4 w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
