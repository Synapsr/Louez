import { Card, Skeleton } from "@louez/ui";

const ROWS = Array.from({ length: 8 }, (_, index) => index);

/** The list while it loads: the table's rows where they fit, the cards otherwise (like the list). */
export const CustomersListSkeleton = () => (
  <div aria-busy="true" className="@container/customers">
    <div className="hidden overflow-hidden corner-m edge-s @[50rem]/customers:block">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_6rem_9rem_1.5rem] gap-xl edge-b-s px-xl py-l">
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
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_6rem_9rem_1.5rem] items-center gap-xl edge-b-s px-xl py-xl last:edge-none"
        >
          <div className="space-y-m">
            <Skeleton className="h-4 w-full max-w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
          <div className="space-y-m">
            <Skeleton className="h-3.5 w-full max-w-44" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <Skeleton className="mx-auto h-5 w-7 corner-full" />
          <Skeleton className="ms-auto h-4 w-16" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="size-6" />
        </div>
      ))}
    </div>

    <Card className="divide-y overflow-hidden @[50rem]/customers:hidden">
      {ROWS.map((row) => (
        <div key={row} className="flex items-center gap-l py-xl ps-xl pe-xl">
          <div className="min-w-0 flex-1 space-y-m">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-28" />
          </div>
          <div className="flex flex-col items-end gap-m">
            <Skeleton className="h-5 w-7 corner-full" />
            <Skeleton className="h-4 w-14" />
          </div>
          <Skeleton className="size-6" />
        </div>
      ))}
    </Card>
  </div>
);
