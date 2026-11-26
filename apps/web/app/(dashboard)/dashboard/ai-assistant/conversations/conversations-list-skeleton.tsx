import { Skeleton } from "@louez/ui";

const ROWS = ["row-1", "row-2", "row-3", "row-4", "row-5"];

/**
 * The list's shape while its first page loads: the table's rows from `md`
 * (channel, date, first message, exchange, credits, status), the cards on a
 * phone. Shared by the route's loading state and the section's first fetch.
 */
export const ConversationsListSkeleton = () => (
  <div aria-busy="true">
    <div className="hidden divide-y md:block">
      <div className="flex gap-4 pb-3">
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 flex-1" />
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-20" />
      </div>
      {ROWS.map((row) => (
        <div key={row} className="flex items-center gap-4 py-4">
          <Skeleton className="size-8 shrink-0 rounded-lg" />
          <div className="w-20 space-y-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-10" />
          </div>
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-5 w-20 rounded-md" />
        </div>
      ))}
    </div>

    <div className="divide-y md:hidden">
      {ROWS.map((row) => (
        <div key={row} className="flex gap-3 py-3">
          <Skeleton className="size-8 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex justify-between gap-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-5 w-20 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  </div>
);
