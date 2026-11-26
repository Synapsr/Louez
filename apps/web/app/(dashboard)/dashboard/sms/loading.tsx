import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";

/** The SMS page's shape: title and month, the quota card, then the history table. */
const SmsLoading = () => (
  <div className="space-y-6">
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-9 w-[180px] shrink-0" />
    </div>

    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-lg" />
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Skeleton className="h-10 w-28 rounded-md" />
        <div className="flex items-center gap-4">
          <Skeleton className="h-14 flex-1 rounded-lg" />
          <Skeleton className="h-14 flex-1 rounded-lg" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </CardHeader>
      <CardContent>
        <div className="rounded-md border">
          {["row-1", "row-2", "row-3", "row-4", "row-5"].map((row) => (
            <div key={row} className="grid grid-cols-4 gap-4 border-b p-4 last:border-0">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-4 w-16 justify-self-center" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  </div>
);

export default SmsLoading;
