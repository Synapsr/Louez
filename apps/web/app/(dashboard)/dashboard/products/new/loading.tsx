import { Card, CardContent, CardHeader, Skeleton } from '@louez/ui'
import { PageHeaderSkeleton } from '@louez/ui/components/page-header'

/**
 * The new-product form's outline while it loads: title, the "Produit" card
 * (photos, name and categories, description) on the left, publication and
 * preview on the right, the actions at the bottom. Without it, the list's
 * skeleton showed on the way to the form.
 */
export default function NewProductLoading() {
  return (
    <div className="space-y-xxl">
      {/* Title and description */}
      <PageHeaderSkeleton />

      <div className="grid items-start gap-xxl lg:grid-cols-3">
        {/* Produit: number and title, photos, name and categories, description */}
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="space-y-m">
            <div className="flex items-center gap-m">
              <Skeleton className="size-6 corner-full" />
              <Skeleton className="h-6 w-28" />
            </div>
            <Skeleton className="h-4 w-64 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-xxl">
            <div className="space-y-m">
              <Skeleton className="h-4 w-16" />
              <div className="grid grid-cols-2 gap-l sm:flex">
                <Skeleton className="aspect-square corner-m sm:size-36" />
                <Skeleton className="aspect-square corner-m sm:size-36" />
              </div>
            </div>
            <div className="grid gap-xl sm:grid-cols-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="space-y-m">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-9 w-full pointer-coarse:h-11" />
                </div>
              ))}
            </div>
            <div className="space-y-m">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-40 w-full" />
            </div>
          </CardContent>
        </Card>

        {/* Publication and preview */}
        <div className="hidden min-w-0 space-y-xxl lg:block">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-28" />
            </CardHeader>
            <CardContent className="space-y-l">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-4 w-36" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="space-y-m">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </CardHeader>
            <CardContent>
              <Skeleton className="aspect-[4/3] w-full corner-l" />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Cancel, create */}
      <div className="flex justify-between gap-l">
        <Skeleton className="h-11 w-24" />
        <Skeleton className="h-11 w-48" />
      </div>
    </div>
  )
}
