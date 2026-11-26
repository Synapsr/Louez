import { Card, CardContent, CardHeader, Skeleton } from '@louez/ui'

/**
 * The customer's own outline while it loads: back, avatar, name and contact
 * with the header's buttons; notes and history on the left, the summary over
 * the record on the right. Without it, the list's skeleton showed on the way
 * to a customer.
 */
export default function CustomerDetailLoading() {
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Back, avatar, name and contact; the header's buttons */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <Skeleton className="h-9 w-9 shrink-0 rounded-lg max-sm:size-11" />
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-48 max-w-full" />
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-28" />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Skeleton className="hidden h-9 w-28 sm:block" />
          <Skeleton className="hidden h-9 w-40 sm:block" />
          <Skeleton className="h-9 w-9 max-sm:size-11" />
        </div>
      </div>

      <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
          {/* Notes */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-24" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-9 w-32" />
            </CardContent>
          </Card>

          {/* Reservations */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
            </CardHeader>
            <CardContent className="divide-y">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-5 w-56 max-w-full" />
                    <Skeleton className="h-4 w-36" />
                  </div>
                  <Skeleton className="h-5 w-20 shrink-0" />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* Summary */}
          <Card>
            <CardContent className="grid grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Record */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-28" />
            </CardHeader>
            <CardContent className="space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-4 w-40 max-w-full" />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
