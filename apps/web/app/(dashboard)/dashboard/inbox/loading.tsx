import { Card, CardPanel, Skeleton } from "@louez/ui";

/** The "À vérifier" page's shape: title, then the card of items to check. */
const InboxLoading = () => (
  <div className="mx-auto max-w-4xl space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>

    <Card>
      <CardPanel className="divide-border divide-y p-2 sm:p-3">
        {["row-1", "row-2", "row-3", "row-4"].map((row) => (
          <div key={row} className="flex items-center gap-3 px-2 py-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-1.5">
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
