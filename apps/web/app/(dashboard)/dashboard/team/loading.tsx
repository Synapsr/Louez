import { Card, Skeleton } from "@louez/ui";

/** The team page's shape: title, the invite form, then one row per member. */
const TeamLoading = () => (
  <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-7 w-40 sm:h-8" />
      <Skeleton className="h-4 w-72 max-w-full" />
    </div>

    <Card className="overflow-hidden">
      <div className="bg-muted/40 border-border/70 space-y-3 border-b p-4 sm:p-5">
        <Skeleton className="h-4 w-36" />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-9 flex-1" />
          <Skeleton className="h-9 w-full sm:w-36" />
          <Skeleton className="h-9 w-full sm:w-28" />
        </div>
      </div>
      {["row-1", "row-2", "row-3"].map((row) => (
        <div key={row} className="flex items-center gap-3 border-b px-4 py-3 last:border-0 sm:px-5">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
          <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
        </div>
      ))}
    </Card>
  </div>
);

export default TeamLoading;
