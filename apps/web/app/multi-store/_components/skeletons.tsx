import { Card, CardPanel, Skeleton } from "@louez/ui";

/** Loading shapes of the multi-store blocks, drawn like the final cards. */

export function StatCardSkeleton() {
  return (
    <Card className="h-full">
      <CardPanel className="flex h-full flex-col gap-l p-l sm:p-xl">
        <div className="flex items-start justify-between gap-s sm:gap-m">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="size-8 corner-m" />
        </div>
        <div className="space-y-m">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-36" />
        </div>
      </CardPanel>
    </Card>
  );
}

export function AggregateStatsSkeleton() {
  return (
    <div className="grid gap-xl md:grid-cols-3">
      <StatCardSkeleton />
      <StatCardSkeleton />
      <StatCardSkeleton />
    </div>
  );
}

function SectionCardSkeleton({
  withDescription = false,
  children,
}: {
  withDescription?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-center gap-l p-xl pb-l sm:p-xxl sm:pb-l">
        <Skeleton className="size-9 corner-m" />
        <div className="min-w-0 flex-1 space-y-s">
          <Skeleton className="h-5 w-40" />
          {withDescription && <Skeleton className="h-4 w-full max-w-64" />}
        </div>
      </div>
      <CardPanel className="p-xl pt-zero sm:p-xxl sm:pt-zero">{children}</CardPanel>
    </Card>
  );
}

export function TableSkeleton() {
  return (
    <SectionCardSkeleton>
      <div className="divide-y">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-l py-l">
            <Skeleton className="size-8 shrink-0 corner-full sm:size-9" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-full max-w-40" />
            </div>
            <Skeleton className="hidden h-5 w-20 sm:block" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-10 w-24 corner-l" />
          </div>
        ))}
      </div>
    </SectionCardSkeleton>
  );
}

export function ChartSkeleton() {
  return (
    <SectionCardSkeleton withDescription>
      <div className="space-y-xl">
        <div className="flex flex-wrap gap-m">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-36 corner-l" />
          ))}
        </div>
        <Skeleton className="h-64 w-full sm:h-[300px]" />
      </div>
    </SectionCardSkeleton>
  );
}
