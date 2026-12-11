import { Card, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The team page's shape: title, the invite form, then one row per member. */
const TeamLoading = () => (
  <div className="mx-auto max-w-3xl space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <Card className="overflow-hidden">
      <div className="bg-muted border-border/70 space-y-l edge-b-s p-xl sm:p-xxl">
        <Skeleton className="h-4 w-36" />
        <div className="flex flex-col gap-m sm:flex-row">
          <Skeleton className="h-9 flex-1" />
          <Skeleton className="h-9 w-full sm:w-36" />
          <Skeleton className="h-9 w-full sm:w-28" />
        </div>
      </div>
      {["row-1", "row-2", "row-3"].map((row) => (
        <div
          key={row}
          className="flex items-center gap-l edge-b-s px-xl py-l last:edge-none sm:px-xxl"
        >
          <Skeleton className="size-9 shrink-0 corner-full" />
          <div className="min-w-0 flex-1 space-y-s">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
          <Skeleton className="h-5 w-20 shrink-0 corner-full" />
        </div>
      ))}
    </Card>
  </div>
);

export default TeamLoading;
