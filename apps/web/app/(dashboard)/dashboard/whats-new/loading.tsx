"use client";

import { usePathname } from "next/navigation";

import { Skeleton } from "@louez/ui";

/** One card of a month: the demo window, then badge and date, title, two lines. */
const EntryCardSkeleton = () => (
  <div className="bg-card shadow-card grid grid-cols-1 gap-l corner-xl p-m sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] sm:items-center sm:gap-xxl">
    <Skeleton className="aspect-1734/1080 w-full corner-m" />
    <div className="space-y-m px-m pb-m sm:px-zero sm:py-m">
      <Skeleton className="h-5 w-40 max-w-full corner-full" />
      <Skeleton className="h-4 w-56 max-w-full" />
      <Skeleton className="h-3.5 w-full max-w-md" />
      <Skeleton className="h-3.5 w-3/4 max-w-sm" />
    </div>
  </div>
);

/**
 * The changelog and an entry's own page share this boundary: each gets its
 * own shape, read from the address being opened.
 */
const WhatsNewLoading = () => {
  const pathname = usePathname();
  const isEntry = /\/dashboard\/whats-new\/[^/]+/.test(pathname);

  if (isEntry) {
    return (
      <div className="mx-auto max-w-2xl">
        <Skeleton className="h-8 w-44" />
        <div className="mt-xxl space-y-xl">
          <div className="flex items-center gap-m">
            <Skeleton className="h-5 w-24 corner-full" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="h-8 w-full max-w-lg sm:h-9" />
          <Skeleton className="h-5 w-full max-w-xl" />
          <Skeleton className="mt-[calc(var(--space-xxl)*4/3)] aspect-video w-full corner-l" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-xxl sm:space-y-[calc(var(--space-xxl)*4/3)]">
      <div className="space-y-s">
        <Skeleton className="h-7 w-40 sm:h-8" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-9 w-full max-w-md corner-m" />
      {/* The lead entry: its demo on the sky, its words beside it. */}
      <div className="bg-card shadow-card grid gap-m corner-xl p-m md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Skeleton className="min-h-44 w-full corner-m md:min-h-64" />
        <div className="flex flex-col justify-center gap-l px-l pt-m pb-xl sm:px-xxl sm:py-xxl">
          <Skeleton className="h-5 w-32 corner-full" />
          <Skeleton className="h-7 w-full max-w-xs" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
      <section>
        <Skeleton className="h-3 w-28" />
        <div className="mt-l space-y-l">
          <EntryCardSkeleton />
          <EntryCardSkeleton />
          <EntryCardSkeleton />
        </div>
      </section>
    </div>
  );
};

export default WhatsNewLoading;
