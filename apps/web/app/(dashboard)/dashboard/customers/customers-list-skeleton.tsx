import { Card, Skeleton } from "@louez/ui";

const ROWS = Array.from({ length: 8 }, (_, index) => index);

/** The list while it loads: the table's rows on a computer, the cards on a phone. */
export const CustomersListSkeleton = () => (
  <div aria-busy="true">
    <div className="hidden overflow-hidden rounded-lg border sm:block">
      <div className="grid grid-cols-[2fr_2fr_1fr_1fr_1fr_40px] gap-4 border-b px-4 py-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-16" />
        <Skeleton className="mx-auto h-4 w-20" />
        <Skeleton className="ms-auto h-4 w-20" />
        <Skeleton className="h-4 w-24" />
        <span />
      </div>
      {ROWS.map((row) => (
        <div
          key={row}
          className="grid grid-cols-[2fr_2fr_1fr_1fr_1fr_40px] items-center gap-4 border-b px-4 py-4 last:border-0"
        >
          <div className="space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-44" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <Skeleton className="mx-auto h-5 w-7 rounded-full" />
          <Skeleton className="ms-auto h-4 w-16" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="size-6" />
        </div>
      ))}
    </div>

    <Card className="divide-y overflow-hidden sm:hidden">
      {ROWS.map((row) => (
        <div key={row} className="flex items-center gap-3 py-3.5 ps-4 pe-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Skeleton className="h-5 w-7 rounded-full" />
            <Skeleton className="h-4 w-14" />
          </div>
          <Skeleton className="size-6" />
        </div>
      ))}
    </Card>
  </div>
);
