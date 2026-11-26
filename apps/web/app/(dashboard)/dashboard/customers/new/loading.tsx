import { Card, CardContent, CardHeader, Skeleton } from '@louez/ui'

/**
 * The new-customer form's outline while it loads: back and title, the fields
 * card, the notes card, the actions. Without it, the list's skeleton showed
 * on the way to the form.
 */
export default function NewCustomerLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      {/* Back, title and description */}
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9 shrink-0 rounded-lg max-md:size-11" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </div>

      <div className="space-y-4 sm:space-y-6">
        {/* Fields: the type switch, then the essentials */}
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-32" />
          </CardHeader>
          <CardContent className="grid gap-6">
            <Skeleton className="h-9 w-64 max-w-full" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-full" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Internal notes */}
        <Card>
          <CardHeader className="space-y-2">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>

        {/* Cancel, create */}
        <div className="flex justify-end gap-3">
          <Skeleton className="h-9 w-24 max-md:h-11 max-md:flex-1" />
          <Skeleton className="h-9 w-36 max-md:h-11 max-md:flex-1" />
        </div>
      </div>
    </div>
  )
}
