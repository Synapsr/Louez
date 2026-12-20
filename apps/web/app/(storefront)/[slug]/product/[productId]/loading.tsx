import { Skeleton } from "@louez/ui";

import { StorefrontSection } from "@/components/storefront/ui/storefront-section";

const RELATED_PLACEHOLDERS = 4;

/** Same grid as the page: breadcrumb, gallery, booking column, description, related. */
export default function ProductLoading() {
  return (
    <StorefrontSection
      spacing="tight"
      contentClassName="grid gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-x-12"
    >
      <div className="col-span-full flex items-center gap-m lg:row-start-1">
        <Skeleton className="h-4 w-14" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-32" />
      </div>

      <div className="flex flex-col gap-l lg:col-start-1 lg:row-start-2">
        <Skeleton className="aspect-4/3 w-full corner-xl" />
        <div className="hidden gap-m lg:flex">
          {Array.from({ length: RELATED_PLACEHOLDERS }, (_, index) => (
            <Skeleton key={index} className="aspect-4/3 w-20 corner-m" />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-xxl lg:col-start-2 lg:row-span-2 lg:row-start-2">
        <div className="flex flex-col gap-l">
          <Skeleton className="h-9 w-24 corner-full" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="flex flex-col gap-xxl corner-xl bg-card p-xl shadow-card sm:p-xxl">
          <Skeleton className="h-11 w-full corner-m" />
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-11 w-32 corner-m sm:h-9" />
          </div>
          <Skeleton className="hidden h-10 w-full corner-m lg:block" />
        </div>
      </div>

      <div className="flex flex-col gap-l lg:col-start-1 lg:row-start-3">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>

      <div className="col-span-full flex flex-col gap-xl lg:row-start-4 sm:gap-xxl">
        <Skeleton className="h-7 w-48" />
        <div className="grid grid-cols-2 gap-l md:grid-cols-3 md:gap-xl lg:grid-cols-4">
          {Array.from({ length: RELATED_PLACEHOLDERS }, (_, index) => (
            <div key={index} className="flex flex-col gap-m corner-xl bg-card shadow-card">
              <Skeleton className="aspect-4/3 w-full corner-t-xl corner-b-zero" />
              <div className="flex flex-col gap-m px-l pb-l">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </StorefrontSection>
  );
}
