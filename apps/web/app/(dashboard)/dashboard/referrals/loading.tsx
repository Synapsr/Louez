import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";

/** The referrals page's shape: title, the link block, three counters, the list. */
const ReferralsLoading = () => (
  <div className="mx-auto max-w-4xl space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>

    <div className="border-primary/20 bg-primary/5 space-y-6 rounded-xl border p-6 md:p-8">
      <div className="flex items-center gap-4 sm:gap-5">
        <Skeleton className="size-14 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-6 w-52 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-11 w-full rounded-lg" />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 w-full sm:w-36" />
      </div>
    </div>

    <div className="grid gap-4 sm:grid-cols-3">
      {["stat-1", "stat-2", "stat-3"].map((stat) => (
        <Card key={stat}>
          <CardHeader className="pb-2">
            <Skeleton className="h-4 w-28" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-8 w-16 rounded-md" />
          </CardContent>
        </Card>
      ))}
    </div>

    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-40" />
      </CardHeader>
      <CardContent className="space-y-3">
        {["row-1", "row-2", "row-3"].map((row) => (
          <div key={row} className="flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-48 max-w-[60%]" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  </div>
);

export default ReferralsLoading;
