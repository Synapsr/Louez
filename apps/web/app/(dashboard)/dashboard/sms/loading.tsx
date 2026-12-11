import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The SMS page's shape: title and month, the quota card, then the history table. */
const SmsLoading = () => (
  <div className="space-y-xxl">
    <PageHeaderSkeleton actions={1} />

    <Card>
      <CardHeader className="pb-m">
        <div className="flex items-center gap-l">
          <Skeleton className="size-9 corner-m" />
          <div className="space-y-s">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-xl">
        <Skeleton className="h-10 w-28 corner-s" />
        <div className="flex items-center gap-xl">
          <Skeleton className="h-14 flex-1 corner-m" />
          <Skeleton className="h-14 flex-1 corner-m" />
        </div>
        <Skeleton className="h-2 w-full corner-full" />
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent>
        <div className="corner-s edge-s">
          {["row-1", "row-2", "row-3", "row-4", "row-5"].map((row) => (
            <div key={row} className="grid grid-cols-4 gap-xl edge-b-s p-xl last:edge-none">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-20 corner-full" />
              <Skeleton className="h-4 w-16 justify-self-center" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  </div>
);

export default SmsLoading;
