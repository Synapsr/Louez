import { Card, CardPanel, Skeleton } from "@louez/ui";

import { ConversationsListSkeleton } from "./conversations-list-skeleton";

/** The conversations page's shape: its heading, then the card with the filters and the list. */
const ConversationsLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-4 sm:space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-4 w-96 max-w-full" />
    </div>

    <Card>
      <CardPanel className="space-y-4 p-4 sm:p-5">
        <Skeleton className="h-9 w-full rounded-lg sm:w-72" />
        <ConversationsListSkeleton />
      </CardPanel>
    </Card>
  </div>
);

export default ConversationsLoading;
