import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import {
  DataTableSkeleton,
  ListCardsSkeleton,
  ListSkeleton,
  ListToolbarSkeleton,
} from "@/components/dashboard/shared/page-skeletons";

/**
 * The archive as it lands (reservation-archive-content.tsx): the way back to
 * the reservations, the title, the search and the year, then the table, or
 * the cards on a phone.
 */
export default function ReservationArchiveLoading() {
  return (
    <div className="space-y-xxl">
      <div className="space-y-l">
        <Skeleton className="h-5 w-40" />
        <PageHeaderSkeleton />
      </div>

      <div className="space-y-xl">
        <ListToolbarSkeleton controls={["flex-1 sm:w-72 sm:flex-none", "w-full sm:w-44"]} />
        <ListSkeleton
          tableClassName="hidden sm:block"
          cardsClassName="sm:hidden"
          table={
            <DataTableSkeleton
              columns={[
                { cell: "text", width: "w-20" },
                { cell: "text" },
                { cell: "text", width: "w-32" },
                { cell: "badge" },
                { cell: "lines", align: "end", width: "w-16" },
                { cell: "text", width: "w-24" },
              ]}
            />
          }
          cards={<ListCardsSkeleton rows={6} />}
        />
      </div>
    </div>
  );
}
