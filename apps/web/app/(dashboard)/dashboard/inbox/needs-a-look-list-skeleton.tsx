import { Skeleton } from "@louez/ui";

/** The list's shape while it loads: rows on the page, no card around them. */
export const NeedsALookListSkeleton = () => (
  <div className="divide-border/70 divide-y">
    {["row-1", "row-2", "row-3", "row-4"].map((row) => (
      <div key={row} className="flex items-center gap-l py-l">
        <Skeleton className="size-9 shrink-0 corner-m" />
        <div className="min-w-0 flex-1 space-y-s">
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        <Skeleton className="h-8 w-28 shrink-0 max-sm:hidden" />
      </div>
    ))}
  </div>
);
