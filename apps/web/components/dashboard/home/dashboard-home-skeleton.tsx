import { Skeleton } from "@louez/ui";

/** Same shape as the home: greeting, then the two full-height cards. */
export const DashboardHomeSkeleton = () => {
  return (
    <div className="flex flex-col gap-xxl sm:gap-xxl lg:min-h-[calc(100svh-8.5rem)]">
      <div className="space-y-m">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid flex-1 items-stretch gap-xl lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-xxl">
        <Skeleton className="min-h-72 corner-xl" />
        <Skeleton className="min-h-72 corner-xl" />
      </div>
    </div>
  );
};
