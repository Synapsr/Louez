import { Card, CardPanel, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { ConversationsListSkeleton } from "./conversations-list-skeleton";

/** The conversations page's shape: its heading, then the card with the filters and the list. */
const ConversationsLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <Card>
      <CardPanel className="space-y-xl p-xl sm:p-xxl">
        <Skeleton className="h-9 w-full corner-m sm:w-72" />
        <ConversationsListSkeleton />
      </CardPanel>
    </Card>
  </div>
);

export default ConversationsLoading;
