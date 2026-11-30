"use client";

import { usePathname } from "next/navigation";

import { Skeleton } from "@louez/ui";

/** One card of a month: the demo window, then badge and date, title, two lines. */
const EntryCardSkeleton = () => (
  <div className="bg-card border-border/70 grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-3 rounded-[20px] border p-2 sm:grid-cols-[15rem_minmax(0,1fr)] sm:items-center sm:gap-5">
    <Skeleton className="aspect-1734/1080 w-full rounded-[12px] sm:rounded-[14px]" />
    <div className="space-y-2 py-0.5 sm:py-2">
      <Skeleton className="h-5 w-40 max-w-full rounded-full" />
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
        <div className="mt-6 space-y-4">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="h-8 w-full max-w-lg sm:h-9" />
          <Skeleton className="h-5 w-full max-w-xl" />
          <Skeleton className="mt-8 aspect-video w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 sm:space-y-8">
      <div className="space-y-1.5">
        <Skeleton className="h-7 w-40 sm:h-8" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-9 w-full max-w-md rounded-lg" />
      {/* The lead entry: its demo on the sky, its words beside it. */}
      <div className="bg-card border-border/70 shadow-card grid gap-2 rounded-[22px] border p-2 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Skeleton className="min-h-44 w-full rounded-[16px] md:min-h-64" />
        <div className="flex flex-col justify-center gap-3 px-3 pt-2 pb-4 sm:px-6 sm:py-6">
          <Skeleton className="h-5 w-32 rounded-full" />
          <Skeleton className="h-7 w-full max-w-xs" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
      <section>
        <Skeleton className="h-3 w-28" />
        <div className="mt-3 space-y-2.5">
          <EntryCardSkeleton />
          <EntryCardSkeleton />
          <EntryCardSkeleton />
        </div>
      </section>
    </div>
  );
};

export default WhatsNewLoading;
