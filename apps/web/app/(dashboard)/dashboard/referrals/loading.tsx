import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The referrals page's shape: title, the programme card (reward, link, figures), the list. */
const ReferralsLoading = () => (
  <div className="mx-auto max-w-4xl space-y-xxl">
    <PageHeaderSkeleton />

    <Card>
      <CardContent className="space-y-xl">
        <div className="space-y-m">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-7 w-72 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-full corner-full" />
        <div className="flex gap-xxl">
          {["figure-1", "figure-2", "figure-3"].map((figure) => (
            <div key={figure} className="space-y-s">
              <Skeleton className="h-6 w-10" />
              <Skeleton className="h-3 w-20" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-40" />
      </CardHeader>
      <CardContent className="space-y-l">
        {["row-1", "row-2", "row-3"].map((row) => (
          <div key={row} className="flex items-center justify-between gap-xl">
            <Skeleton className="h-4 w-48 max-w-[60%]" />
            <Skeleton className="h-5 w-20 corner-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  </div>
);

export default ReferralsLoading;
