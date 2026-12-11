import { Skeleton } from '@louez/ui'
import { Card, CardContent, CardHeader } from '@louez/ui'
import { PageHeaderSkeleton } from '@louez/ui/components/page-header'

export default function ProductsLoading() {
  return (
    <div className="space-y-xxl">
      {/* Header */}
      <PageHeaderSkeleton actions={1} />

      {/* Filters */}
      <div className="flex gap-xl">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-32" />
      </div>

      {/* Products Grid */}
      <div className="grid gap-xl sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i}>
            <Skeleton className="aspect-square w-full" />
            <CardHeader className="pb-m">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-6 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
