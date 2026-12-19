import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { ConversationsListSkeleton } from "./conversations-list-skeleton";

/** The conversations page's shape: its heading, the filters, then the list in its frame. */
const ConversationsLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <div className="space-y-xl">
      <Skeleton className="h-9 w-full corner-m sm:w-72" />
      <ConversationsListSkeleton />
    </div>
  </div>
);

export default ConversationsLoading;
