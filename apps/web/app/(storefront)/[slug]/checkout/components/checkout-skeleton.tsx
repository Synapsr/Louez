import { Skeleton } from "@louez/ui";

export const CheckoutSkeleton = () => (
  <div className="flex flex-col gap-xxl">
    <Skeleton className="h-5 w-24" />
    <Skeleton className="h-8 w-64" />
    <Skeleton className="h-14 w-full corner-xl lg:hidden" />
    <Skeleton className="h-10 w-full" />

    <div className="grid items-start gap-xxl lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-[calc(var(--space-xxl)*4/3)]">
      <div className="flex flex-col gap-xl">
        <Skeleton className="h-7 w-40" />
        <div className="flex flex-col gap-m">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="grid gap-l sm:grid-cols-2">
          <div className="flex flex-col gap-m">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-9 w-full" />
          </div>
          <div className="flex flex-col gap-m">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-9 w-full" />
          </div>
        </div>
        <div className="flex flex-col gap-m">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-9 w-full" />
        </div>
        <Skeleton className="mt-m h-12 w-full lg:ml-auto lg:h-10 lg:w-40" />
      </div>

      <div className="hidden flex-col gap-xl corner-xl bg-card p-xxl shadow-card lg:flex">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-9 w-full corner-m" />
        {Array.from({ length: 2 }, (_, index) => (
          <div key={index} className="flex gap-l">
            <Skeleton className="h-12 w-16 shrink-0 corner-m" />
            <div className="flex flex-1 flex-col gap-xs">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-4 w-14" />
          </div>
        ))}
        <div className="flex flex-col gap-m edge-t-s pt-l">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      </div>
    </div>
  </div>
);
