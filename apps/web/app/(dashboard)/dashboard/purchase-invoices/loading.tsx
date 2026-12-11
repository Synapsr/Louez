import { Card, CardContent, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

const PurchaseInvoicesLoading = () => (
  <div className="mx-auto max-w-6xl space-y-xxl">
    <PageHeaderSkeleton />

    <Card>
      <CardContent className="p-zero">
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
      </CardContent>
    </Card>
  </div>
);

export default PurchaseInvoicesLoading;
