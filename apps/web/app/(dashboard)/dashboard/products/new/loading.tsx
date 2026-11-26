import { Card, CardContent, CardHeader, Skeleton } from '@louez/ui'

/**
 * The new-product form's outline while it loads: title, the "Produit" card
 * (photos, name and categories, description) on the left, publication and
 * preview on the right, the actions at the bottom. Without it, the list's
 * skeleton showed on the way to the form.
 */
export default function NewProductLoading() {
  return (
    <div className="space-y-6">
      {/* Title and description */}
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        {/* Produit: number and title, photos, name and categories, description */}
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-6 w-28" />
            </div>
            <Skeleton className="h-4 w-64 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Skeleton className="h-4 w-16" />
              <div className="grid grid-cols-2 gap-3 sm:flex">
                <Skeleton className="aspect-square rounded-lg sm:size-36" />
                <Skeleton className="aspect-square rounded-lg sm:size-36" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-9 w-full max-sm:h-11" />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-40 w-full" />
            </div>
          </CardContent>
        </Card>

        {/* Publication and preview */}
        <div className="hidden min-w-0 space-y-6 lg:block">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-28" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-4 w-36" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="space-y-2">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </CardHeader>
            <CardContent>
              <Skeleton className="aspect-[4/3] w-full rounded-xl" />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Cancel, create */}
      <div className="flex justify-between gap-3">
        <Skeleton className="h-11 w-24" />
        <Skeleton className="h-11 w-48" />
      </div>
    </div>
  )
}
