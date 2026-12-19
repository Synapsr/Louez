import { Skeleton } from "@louez/ui";

/** One flat section of the editing column, a hairline between two of them. */
const SectionSkeleton = ({ children }: { children: React.ReactNode }) => (
  <div className="min-w-0 space-y-l edge-t-s border-border pt-xxl first:edge-t-none first:pt-zero">
    {children}
  </div>
);

/**
 * The editor's outline while it loads, so the click on Edit answers at once:
 * the way back, the title and the number, Cancel and Save; on the left the
 * customer, the dates, the items and the pickup; on the right the summary.
 */
export default function EditReservationLoading() {
  return (
    <div className="@container/detail">
      <div className="flex items-center gap-m">
        <Skeleton className="size-9 shrink-0" />
        <div className="flex min-w-0 flex-1 items-center gap-l">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-6 w-24" />
        </div>
        <div className="flex shrink-0 items-center gap-m">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>

      <div className="mt-l flex flex-col gap-xxl @min-[56rem]/detail:grid @min-[56rem]/detail:grid-cols-[minmax(0,1fr)_24rem] @min-[56rem]/detail:items-start @min-[56rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
        <div className="flex min-w-0 flex-col gap-xxl">
          {/* The customer */}
          <SectionSkeleton>
            <div className="flex items-center gap-l">
              <Skeleton className="size-9 shrink-0 corner-full" />
              <div className="min-w-0 flex-1 space-y-m">
                <Skeleton className="h-5 w-48 max-w-full" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            </div>
          </SectionSkeleton>
          {/* The dates */}
          <SectionSkeleton>
            <Skeleton className="h-5 w-32" />
            <div className="grid gap-m sm:grid-cols-2">
              <Skeleton className="h-10 w-full corner-m" />
              <Skeleton className="h-10 w-full corner-m" />
            </div>
          </SectionSkeleton>
          {/* The items */}
          <SectionSkeleton>
            <Skeleton className="h-5 w-28" />
            {Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="flex items-center gap-l">
                <Skeleton className="aspect-4/3 h-10 shrink-0 corner-s" />
                <div className="min-w-0 flex-1 space-y-s">
                  <Skeleton className="h-4 w-56 max-w-full" />
                  <Skeleton className="h-4 w-32" />
                </div>
                <Skeleton className="h-9 w-28 shrink-0 corner-m" />
                <Skeleton className="h-5 w-20 shrink-0" />
              </div>
            ))}
            <div className="flex gap-m">
              <Skeleton className="h-9 w-40 corner-m" />
              <Skeleton className="h-9 w-36 corner-m" />
            </div>
          </SectionSkeleton>
          {/* The pickup */}
          <SectionSkeleton>
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-10 w-full corner-m" />
          </SectionSkeleton>
        </div>

        {/* The summary */}
        <div className="min-w-0 space-y-l corner-l border border-border p-l">
          <Skeleton className="h-5 w-32" />
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-center justify-between gap-m">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
          <Skeleton className="h-12 w-full corner-m" />
        </div>
      </div>
    </div>
  );
}
