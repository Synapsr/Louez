import { Card, CardHeader, CardPanel, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { AI_SKELETON } from "@/components/dashboard/ai-credits/ai-tone";

/** A section's title and its one-line description. */
const HeadingSkeleton = ({ title = "w-40" }: { title?: string }) => (
  <div className="min-w-0 space-y-m">
    <Skeleton className={cn("h-5 max-w-full", title)} />
    <Skeleton className="h-4 w-64 max-w-full" />
  </div>
);

/**
 * The credits page's shape, card for card: what the plan includes this
 * month (its gauge and the offer under it), the prepaid credits with their
 * recharge and automatic recharge, what credits unlock, then the history
 * headed by the month's spend.
 */
const AiCreditsLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <div className="flex flex-col gap-xl sm:gap-xxl">
      {/* Included this month: the figure, the gauge, the offer. */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-xl">
          <HeadingSkeleton />
          <Skeleton className="h-7 w-28 shrink-0" />
        </CardHeader>
        <CardPanel className="space-y-xxl">
          <Skeleton className={cn("h-2.5 w-full corner-full", AI_SKELETON)} />
          <Skeleton className={cn("h-24 w-full corner-l sm:h-20", AI_SKELETON)} />
        </CardPanel>
      </Card>

      {/* Prepaid credits: title and "Recharge", the figure, its line, automatic recharge. */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-xl">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-10 w-32 shrink-0 corner-l" />
        </CardHeader>
        <CardPanel className="space-y-xxl">
          <div className="space-y-l">
            <Skeleton className="h-11 w-36 sm:h-12" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="border-border/70 flex items-start justify-between gap-xl edge-t-s pt-xxl">
            <div className="min-w-0 flex-1 space-y-m">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
            <Skeleton className="h-5 w-9 shrink-0 corner-full" />
          </div>
        </CardPanel>
      </Card>

      {/* What credits unlock: three tiles, each a picture over its lines. */}
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-56 max-w-full" />
        </CardHeader>
        <CardPanel className="grid gap-xxl sm:grid-cols-3 sm:gap-xl">
          {["perk-1", "perk-2", "perk-3"].map((perk) => (
            <div key={perk} className="space-y-l">
              <Skeleton className={cn("aspect-[4/3] w-full corner-l", AI_SKELETON)} />
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          ))}
        </CardPanel>
      </Card>

      {/* History: the month's spend, the two tabs, the ledger's first rows. */}
      <Card>
        <CardHeader>
          <HeadingSkeleton title="w-28" />
        </CardHeader>
        <CardPanel className="space-y-xl">
          <div className="space-y-l">
            <div className="flex items-center justify-between gap-xl">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-5 w-24" />
            </div>
            <Skeleton className={cn("h-3 w-full corner-full", AI_SKELETON)} />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="border-border/70 flex gap-xxl edge-b-s pt-xxl pb-m">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-5 w-28" />
          </div>
          <div className="divide-border/70 divide-y">
            {["row-1", "row-2", "row-3", "row-4", "row-5"].map((row) => (
              <div key={row} className="flex items-center gap-l py-l">
                <Skeleton className="hidden h-8 w-24 sm:block" />
                <Skeleton className={cn("size-10 shrink-0 corner-m", AI_SKELETON)} />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-12" />
              </div>
            ))}
          </div>
        </CardPanel>
      </Card>
    </div>
  </div>
);

export default AiCreditsLoading;
