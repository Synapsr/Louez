import { Skeleton } from "@louez/ui";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";

/** The table's shape while it loads, in the same frame. */
export const PurchaseInvoicesTableSkeleton = () => (
  <div className={LIST_TABLE_FRAME}>
    <div className="edge-b-s p-xl">
      <div className="grid grid-cols-6 gap-xl">
        {["seller", "number", "issueDate", "total", "status", "action"].map((column) => (
          <Skeleton key={column} className="h-4 w-20" />
        ))}
      </div>
    </div>
    {["row-1", "row-2", "row-3", "row-4", "row-5"].map((row) => (
      <div key={row} className="edge-b-s p-xl last:edge-none">
        <div className="grid grid-cols-6 gap-xl">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-20" />
        </div>
      </div>
    ))}
  </div>
);
