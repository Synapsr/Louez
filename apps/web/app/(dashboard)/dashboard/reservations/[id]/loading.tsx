import { Skeleton } from "@louez/ui";

/** One flat section of the reading column, a hairline between two of them. */
const SectionSkeleton = ({ children }: { children: React.ReactNode }) => (
  <div className="min-w-0 space-y-l edge-t-s border-border pt-xxl first:edge-t-none first:pt-zero">
    {children}
  </div>
);

/**
 * The reservation's own outline while it loads, in the page's layout: the
 * way back, the number and its buttons; the reading on the left (the booking's
 * sentence, the customer, items, documents, history), the counter card on the
 * right, level with the sentence (its Ciel band, the transition, the money).
 */
export default function ReservationDetailLoading() {
  return (
    <div className="@container/detail">
      <div className="flex flex-col gap-l">
        <div className="flex items-center gap-m">
          <Skeleton className="size-9 shrink-0" />
          <div className="flex min-w-0 flex-1 items-center gap-l">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-5 w-24" />
          </div>
          <div className="hidden shrink-0 items-center gap-m @min-[40rem]/detail:flex">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-9 w-28" />
          </div>
          <Skeleton className="size-9 @min-[40rem]/detail:hidden" />
        </div>
      </div>

      <div className="mt-l flex flex-col gap-xxl @min-[56rem]/detail:grid @min-[56rem]/detail:grid-cols-[minmax(0,1fr)_24rem] @min-[56rem]/detail:items-start @min-[56rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
        <div className="flex min-w-0 flex-col gap-xxl">
          {/* The sentence, then the customer */}
          <div className="flex min-w-0 flex-col gap-xl">
            <Skeleton className="h-16 w-lg max-w-full corner-l" />
            <div className="flex items-center gap-l">
              <Skeleton className="size-9 shrink-0 corner-full" />
              <div className="min-w-0 flex-1 space-y-m">
                <Skeleton className="h-5 w-48 max-w-full" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            </div>
          </div>
          {/* Items, then the breakdown */}
          <SectionSkeleton>
            <Skeleton className="h-5 w-32" />
            {Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="flex items-start gap-l">
                <Skeleton className="h-9 w-12 shrink-0 corner-s" />
                <div className="min-w-0 flex-1 space-y-s">
                  <Skeleton className="h-4 w-56 max-w-full" />
                  <Skeleton className="h-4 w-32" />
                </div>
                <Skeleton className="h-4 w-16 shrink-0" />
              </div>
            ))}
            <Skeleton className="h-8 w-full" />
          </SectionSkeleton>
          {/* Documents */}
          <SectionSkeleton>
            <Skeleton className="h-5 w-28" />
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex items-center gap-m">
                <Skeleton className="size-4 shrink-0" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-8 w-20 shrink-0 corner-s" />
              </div>
            ))}
          </SectionSkeleton>
          {/* History */}
          <SectionSkeleton>
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </SectionSkeleton>
        </div>

        {/* The counter */}
        <div className="order-first overflow-hidden corner-xl bg-card shadow-card @min-[56rem]/detail:order-none">
          <Skeleton className="m-m mb-zero h-16 corner-m" />
          <div className="space-y-xl px-xxl pt-[calc(var(--space-xxl)*1.5)] pb-xxl">
            <div className="space-y-s">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-28" />
            </div>
            <Skeleton className="h-10 w-full corner-s" />
            <div className="space-y-m">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex justify-between gap-l">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
