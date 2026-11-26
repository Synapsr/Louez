import { Card, CardContent, Skeleton } from "@louez/ui";

const CardHeadingSkeleton = () => (
  <div className="flex items-center gap-3">
    <Skeleton className="size-10 shrink-0 rounded-xl" />
    <div className="min-w-0 flex-1 space-y-1.5">
      <Skeleton className="h-5 w-48 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  </div>
);

/**
 * The credits page's shape: its heading, the balance card, this month's
 * recap, what credits unlock, automatic recharge, then the history.
 */
const AiCreditsLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-4 sm:space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="h-4 w-96 max-w-full" />
    </div>

    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Balance: the big figure, its two lines and the recharge buttons. */}
      <Card>
        <CardContent className="flex flex-col gap-6 p-5 sm:flex-row sm:p-6">
          <Skeleton className="hidden size-24 shrink-0 rounded-full sm:block" />
          <div className="min-w-0 flex-1 space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-14 w-40" />
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-4 w-52 max-w-full" />
            <div className="flex flex-wrap gap-2 pt-2">
              <Skeleton className="h-10 w-32" />
              <Skeleton className="h-10 w-64 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-48 w-full rounded-xl sm:w-72" />
        </CardContent>
      </Card>

      {/* This month: spent, the split bar and its lines. */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <CardHeadingSkeleton />
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-6 w-full rounded-md" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
        </CardContent>
      </Card>

      {/* What credits unlock. */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <Skeleton className="h-5 w-56" />
          <div className="grid gap-3 sm:grid-cols-2">
            {["perk-1", "perk-2", "perk-3", "perk-4"].map((perk) => (
              <Skeleton key={perk} className="h-20 rounded-xl" />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Automatic recharge: one row and its switch. */}
      <Card>
        <CardContent className="flex items-center gap-3 p-4 sm:p-6">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
        </CardContent>
      </Card>

      {/* History: the two tabs and the ledger's first rows. */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <CardHeadingSkeleton />
          <Skeleton className="h-9 w-full rounded-lg sm:w-64" />
          <div className="divide-y">
            {["row-1", "row-2", "row-3", "row-4", "row-5"].map((row) => (
              <div key={row} className="flex items-center gap-3 py-3">
                <Skeleton className="hidden h-8 w-24 sm:block" />
                <Skeleton className="size-10 shrink-0 rounded-lg" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-12" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
);

export default AiCreditsLoading;
