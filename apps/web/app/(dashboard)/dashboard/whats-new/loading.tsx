"use client";

import { usePathname } from "next/navigation";

import { Card, Skeleton } from "@louez/ui";

/** One entry of the changelog: its text beside its demo. */
const EntryCardSkeleton = () => (
  <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
    <div className="min-w-0 flex-1 space-y-2">
      <Skeleton className="h-5 w-24 rounded-full" />
      <Skeleton className="h-5 w-64 max-w-full" />
      <Skeleton className="h-4 w-full max-w-md" />
      <Skeleton className="h-4 w-3/4 max-w-sm" />
    </div>
    <Skeleton className="aspect-video w-full shrink-0 rounded-lg sm:w-56" />
  </Card>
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
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-6">
      <div className="space-y-1">
        <Skeleton className="h-7 w-40 sm:h-8" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="space-y-6 sm:space-y-8">
        <Skeleton className="h-9 w-full max-w-md rounded-lg" />
        <section>
          <Skeleton className="h-3 w-28" />
          <div className="mt-3 space-y-3">
            <EntryCardSkeleton />
            <EntryCardSkeleton />
            <EntryCardSkeleton />
          </div>
        </section>
      </div>
    </div>
  );
};

export default WhatsNewLoading;
