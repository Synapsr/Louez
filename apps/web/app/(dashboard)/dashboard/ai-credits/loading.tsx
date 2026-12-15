import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { AI_SKELETON } from "@/components/dashboard/ai-credits/ai-tone";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";

/**
 * The credits page's shape: the balance in one frame (the month's credits
 * beside the prepaid ones, automatic recharge under them), what credits
 * unlock, then the history's two lines.
 */
const AiCreditsLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <div className="flex flex-col gap-xl sm:gap-xxl">
      {/* The balance: two halves, then automatic recharge. */}
      <div className="bg-card divide-border/70 divide-y corner-xl edge-s">
        <div className="divide-border/70 grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="space-y-m p-xl">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-7 w-36" />
            <Skeleton className={cn("h-2.5 w-full corner-full", AI_SKELETON)} />
            <Skeleton className="h-3 w-40" />
          </div>
          <div className="space-y-m p-xl">
            <Skeleton className="h-4 w-32" />
            <div className="flex items-center justify-between gap-l">
              <Skeleton className="h-7 w-28" />
              <Skeleton className="h-9 w-28 shrink-0" />
            </div>
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
        </div>
        <div className="flex items-start justify-between gap-xl p-xl">
          <div className="min-w-0 flex-1 space-y-m">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-5 w-9 shrink-0 corner-full" />
        </div>
      </div>

      {/* What credits unlock: three tiles, each a picture over its lines. */}
      <div className="space-y-l">
        <Skeleton className="h-5 w-56 max-w-full" />
        <div className="grid gap-xxl sm:grid-cols-3 sm:gap-xl">
          {["perk-1", "perk-2", "perk-3"].map((perk) => (
            <div key={perk} className="space-y-l">
              <Skeleton className={cn("aspect-[4/3] w-full corner-l", AI_SKELETON)} />
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          ))}
        </div>
      </div>

      {/* History: its title, then its two lines (each opens its ledger). */}
      <div className="space-y-l">
        <div className="space-y-s">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <div className={cn(LIST_TABLE_FRAME, "divide-border/70 divide-y")}>
          {["usage", "purchases"].map((row) => (
            <div key={row} className="flex items-center gap-l px-xl py-l">
              <div className="min-w-0 flex-1 space-y-s">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
              <Skeleton className="size-4 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

export default AiCreditsLoading;
