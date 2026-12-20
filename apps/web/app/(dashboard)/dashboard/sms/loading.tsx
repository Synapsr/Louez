import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";

/** The SMS page's shape: title and month, what is left with its gauge, then the month's SMS. */
const SmsLoading = () => (
  <div className="space-y-xxl">
    <PageHeaderSkeleton actions={2} />

    <div className="space-y-m">
      <Skeleton className="h-10 w-48 corner-s" />
      <Skeleton className="h-2 w-full corner-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>

    <div className="space-y-l">
      <Skeleton className="h-6 w-24" />
      <div className="flex flex-wrap items-center gap-m">
        <Skeleton className="h-9 w-full corner-full sm:w-80" />
        <Skeleton className="h-9 w-20 corner-full" />
        <Skeleton className="h-9 w-20 corner-full" />
      </div>
      <div className={LIST_TABLE_FRAME}>
        {["row-1", "row-2", "row-3", "row-4", "row-5"].map((row) => (
          <div key={row} className="flex items-center gap-xl edge-b-s px-xl py-l last:edge-none">
            <div className="w-40 space-y-xs">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="hidden h-4 flex-1 md:block" />
            <Skeleton className="ms-auto h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export default SmsLoading;
