import { Skeleton } from "@louez/ui";

import { ProductGridSkeleton } from "@/components/storefront/product/product-grid-skeleton";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";

/** Same bands as the page: hero, inventory, reassurance line, location. */
const StoreLoading = () => (
  <div aria-busy="true" aria-hidden="true">
    <section className="-mt-14 flex min-h-[70svh] items-end bg-muted md:-mt-16">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-xxl px-xl [--hero-header-clearance:calc(var(--space-xxl)*4)] pt-(--hero-header-clearance) pb-[calc(var(--space-xxl)*4/3)] sm:px-xxl sm:pb-[calc(var(--space-xxl)*2)] lg:px-[calc(var(--space-xxl)*4/3)]">
        <div className="flex max-w-3xl flex-col gap-l">
          <div className="flex gap-m">
            <Skeleton className="h-8 w-28 corner-full" />
            <Skeleton className="h-8 w-16 corner-full" />
          </div>
          <Skeleton className="h-8 w-64 sm:h-9 sm:w-80" />
          <Skeleton className="h-5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-40 w-full max-w-2xl corner-xl" />
      </div>
    </section>

    <StorefrontSection>
      <div className="mb-xl flex items-end justify-between sm:mb-xxl">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-5 w-16" />
      </div>
      <ProductGridSkeleton />
    </StorefrontSection>

    <StorefrontSection spacing="tight">
      <div className="flex flex-wrap justify-center gap-xxl">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-5 w-36" />
        ))}
      </div>
    </StorefrontSection>

    <StorefrontSection>
      <Skeleton className="mb-xl h-7 w-32 sm:mb-xxl" />
      <div className="grid gap-xxl lg:grid-cols-2 lg:gap-[calc(var(--space-xxl)*4/3)]">
        <div className="flex flex-col gap-m">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-l py-s">
              <Skeleton className="size-11 corner-full" />
              <div className="flex flex-col gap-s">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-4 w-40" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="h-64 corner-xl sm:h-80" />
      </div>
    </StorefrontSection>
  </div>
);

export default StoreLoading;
