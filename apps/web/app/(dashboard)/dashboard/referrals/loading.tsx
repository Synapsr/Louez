import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The referrals page's shape: title, the link block, three counters, the list. */
const ReferralsLoading = () => (
  <div className="mx-auto max-w-4xl space-y-xxl">
    <PageHeaderSkeleton />

    <div className="bg-muted space-y-xxl corner-xl p-xxl md:p-[calc(var(--space-xxl)*4/3)]">
      <div className="flex items-center gap-xl sm:gap-xxl">
        <Skeleton className="size-14 shrink-0 corner-full" />
        <div className="min-w-0 flex-1 space-y-m">
          <Skeleton className="h-6 w-52 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-11 w-full corner-m" />
      <div className="flex flex-col gap-m sm:flex-row">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 w-full sm:w-36" />
      </div>
    </div>

    <div className="grid gap-xl sm:grid-cols-3">
      {["stat-1", "stat-2", "stat-3"].map((stat) => (
        <Card key={stat}>
          <CardHeader className="pb-m">
            <Skeleton className="h-4 w-28" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-8 w-16 corner-s" />
          </CardContent>
        </Card>
      ))}
    </div>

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
