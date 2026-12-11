import { Card, CardContent, CardHeader, Skeleton } from '@louez/ui'
import { PageHeaderSkeleton } from '@louez/ui/components/page-header'

/**
 * The new-customer form's outline while it loads: back and title, the fields
 * card, the notes card, the actions. Without it, the list's skeleton showed
 * on the way to the form.
 */
export default function NewCustomerLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-xxl">
      {/* Back, title and description */}
      <div className="flex items-center gap-l">
        <Skeleton className="size-9 shrink-0 corner-m pointer-coarse:size-11" />
        <PageHeaderSkeleton className="min-w-0 flex-1" />
      </div>

      <div className="space-y-xl sm:space-y-xxl">
        {/* Fields: the type switch, then the essentials */}
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-32" />
          </CardHeader>
          <CardContent className="grid gap-xxl">
            <Skeleton className="h-9 w-64 max-w-full" />
            <div className="grid gap-xl sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-m">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Internal notes */}
        <Card>
          <CardHeader className="space-y-m">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>

        {/* Cancel, create */}
        <div className="flex justify-end gap-l">
          <Skeleton className="h-9 w-24 pointer-coarse:h-11 max-md:flex-1" />
          <Skeleton className="h-9 w-36 pointer-coarse:h-11 max-md:flex-1" />
        </div>
      </div>
    </div>
  )
}
