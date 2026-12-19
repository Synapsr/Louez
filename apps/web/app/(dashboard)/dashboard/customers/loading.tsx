import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { LIST_CONTROL, ListToolbar } from "@/components/dashboard/shared/list-toolbar";

import { CustomersListSkeleton } from "./customers-list-skeleton";

/**
 * The customers as they land (customers-page-content.tsx): the title and its
 * add button (the tab bar's « + » on a phone); the bar, the search and the
 * filters on one side, the count and the order on the other; then the list.
 */
export default function CustomersLoading() {
  return (
    <div aria-busy="true" className="space-y-xxl">
      <PageHeaderSkeleton actions={["hidden w-24 sm:block"]} />

      <div className="@container/toolbar">
        <ListToolbar
          end={
            <>
              <Skeleton className="h-4 w-24" />
              <Skeleton className={cn(LIST_CONTROL, "hidden w-[180px] @[42rem]/toolbar:block")} />
            </>
          }
        >
          <Skeleton className={cn(LIST_CONTROL, "min-w-0 flex-1 sm:w-64 sm:flex-none")} />
          <Skeleton className={cn(LIST_CONTROL, "w-24 @[42rem]/toolbar:hidden")} />
          <Skeleton className={cn(LIST_CONTROL, "hidden w-[160px] @[42rem]/toolbar:block")} />
          <Skeleton className={cn(LIST_CONTROL, "hidden w-24 @[42rem]/toolbar:block")} />
        </ListToolbar>
      </div>

      <CustomersListSkeleton />
    </div>
  );
}
