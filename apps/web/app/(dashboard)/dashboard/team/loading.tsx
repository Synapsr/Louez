import { Card, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The team page's shape: title with the invite field beside it, then one row per member. */
const TeamLoading = () => (
  <div className="mx-auto max-w-3xl space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton actions={1} />

    <Card className="overflow-hidden">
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
