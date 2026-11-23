import { Card, CardPanel, Skeleton } from '@louez/ui'

/** Loading shapes of the multi-store blocks, drawn like the final cards. */

export function StatCardSkeleton() {
  return (
    <Card className="h-full">
      <CardPanel className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="size-8 rounded-lg" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-36" />
        </div>
      </CardPanel>
    </Card>
  )
}

export function AggregateStatsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <StatCardSkeleton />
      <StatCardSkeleton />
      <StatCardSkeleton />
    </div>
  )
}

function SectionCardSkeleton({
  withDescription = false,
  children,
}: {
  withDescription?: boolean
  children: React.ReactNode
}) {
  return (
    <Card>
      <div className="flex items-center gap-3 p-4 pb-3 sm:p-5 sm:pb-3">
        <Skeleton className="size-9 rounded-lg" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-5 w-40" />
          {withDescription && <Skeleton className="h-4 w-full max-w-64" />}
        </div>
      </div>
      <CardPanel className="p-4 pt-0 sm:p-5 sm:pt-0">{children}</CardPanel>
    </Card>
  )
}

export function TableSkeleton() {
  return (
    <SectionCardSkeleton>
      <div className="divide-y">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <Skeleton className="size-8 shrink-0 rounded-full sm:size-9" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-full max-w-40" />
            </div>
            <Skeleton className="hidden h-5 w-20 sm:block" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-10 w-24 rounded-[10px]" />
          </div>
        ))}
      </div>
    </SectionCardSkeleton>
  )
}

export function ChartSkeleton() {
  return (
    <SectionCardSkeleton withDescription>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-36 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full sm:h-[300px]" />
      </div>
    </SectionCardSkeleton>
  )
}
