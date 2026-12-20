import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { NeedsALookListSkeleton } from "./needs-a-look-list-skeleton";

/** The "À vérifier" page's shape: title, then the rows of items to check. */
const InboxLoading = () => (
  <div className="mx-auto max-w-4xl space-y-xxl">
    <PageHeaderSkeleton />
    <NeedsALookListSkeleton />
  </div>
);

export default InboxLoading;
