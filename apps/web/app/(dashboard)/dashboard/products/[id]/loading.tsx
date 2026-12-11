import { Skeleton } from '@louez/ui';
import { Card, CardContent, CardHeader } from '@louez/ui';

export default function ProductDetailLoading() {
  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* Header */}
      <div className="flex flex-col gap-l edge-b-s pb-xl sm:flex-row sm:items-start sm:justify-between sm:gap-xl sm:pb-xxl">
        <div className="flex min-w-0 items-start gap-m sm:gap-l">
          <Skeleton className="h-9 w-9 corner-s" />
          <Skeleton className="size-11 corner-m sm:size-14" />
          <div className="min-w-0 flex-1 space-y-m">
            <Skeleton className="h-6 w-full max-w-48 sm:h-7" />
            <Skeleton className="h-5 w-24" />
          </div>
        </div>
        <div className="flex items-center gap-m">
          <Skeleton className="h-9 flex-1 sm:w-24 sm:flex-none" />
          <Skeleton className="h-9 w-9 shrink-0" />
        </div>
      </div>

      <div className="grid gap-xl sm:gap-xxl lg:grid-cols-3">
        {/* Main column */}
        <div className="min-w-0 space-y-xl sm:space-y-xxl lg:col-span-2">
          {/* Stats */}
          <div className="grid grid-cols-2 gap-l sm:gap-xl lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i}>
                <CardContent className="space-y-m p-l sm:p-xl">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-7 w-16" />
                  <Skeleton className="h-3 w-24" />
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Inventory */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>

          {/* Reservations */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-40 w-full" />
            </CardContent>
          </Card>

          {/* Info */}
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
            </CardHeader>
            <CardContent className="space-y-xl">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="min-w-0 space-y-xl sm:space-y-xxl">
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-28" />
            </CardHeader>
            <CardContent className="space-y-l">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-4 w-full" />
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-28" />
            </CardHeader>
            <CardContent className="space-y-l">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
