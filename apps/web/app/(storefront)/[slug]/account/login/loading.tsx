import { Skeleton } from "@louez/ui";

import { StorefrontSection } from "@/components/storefront/ui/storefront-section";

export default function LoginLoading() {
  return (
    <StorefrontSection
      width="narrow"
      className="bg-background sm:py-[calc(var(--space-xxl)*8/3)]"
      contentClassName="max-w-lg"
    >
      <Skeleton className="mb-xxl h-11 w-32" />
      <div className="flex flex-col gap-xxl corner-xl edge-s bg-card p-xxl shadow-card sm:gap-[calc(var(--space-xxl)*4/3)] sm:p-[calc(var(--space-xxl)*4/3)]">
        <div className="flex items-center gap-l">
          <Skeleton className="size-11 corner-xl" />
          <Skeleton className="h-9 w-40" />
        </div>
        <div className="flex flex-col gap-l">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-10 w-full" />
        </div>
        <div className="flex flex-col gap-xl">
          <div className="flex flex-col gap-s">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-12 w-full" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
        <Skeleton className="mx-auto h-3 w-48" />
      </div>
    </StorefrontSection>
  );
}
