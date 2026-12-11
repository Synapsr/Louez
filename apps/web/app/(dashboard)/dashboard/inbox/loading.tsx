import { Card, CardPanel, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The "À vérifier" page's shape: title, then the card of items to check. */
const InboxLoading = () => (
  <div className="mx-auto max-w-4xl space-y-xxl">
    <PageHeaderSkeleton />

    <Card>
      <CardPanel className="divide-border divide-y p-m sm:p-l">
        {["row-1", "row-2", "row-3", "row-4"].map((row) => (
          <div key={row} className="flex items-center gap-l px-m py-l">
            <Skeleton className="size-9 shrink-0 corner-m" />
            <div className="min-w-0 flex-1 space-y-s">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
            <Skeleton className="h-8 w-28 shrink-0 max-sm:hidden" />
          </div>
        ))}
      </CardPanel>
    </Card>
  </div>
);

export default InboxLoading;
