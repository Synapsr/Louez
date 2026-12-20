import Link from "next/link";

import { Button } from "@louez/ui";

import { planUpgradeHref } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { PurchaseEntry } from "@/components/native/purchase-entry";

interface TeamLimitNoticeProps {
  title: string;
  /** Names the plan that lifts the limit: never shown inside the Louez app. */
  description: string;
  /** The limit alone, for the Louez app (lib/native/purchases.ts). */
  inAppDescription: string;
  actionLabel: string;
  /** The plan that lifts it: Pro opens the team, Ultra lifts Pro's cap. */
  plan: "pro" | "ultra";
}

/**
 * Shown in place of the invite form when the plan allows no more members;
 * straight to the plan that does. Inside the Louez app, the limit alone.
 */
export const TeamLimitNotice = ({
  title,
  description,
  inAppDescription,
  actionLabel,
  plan,
}: TeamLimitNoticeProps) => (
  <div className="flex flex-col gap-l @md/team:flex-row @md/team:items-center @md/team:gap-xxl">
    <div className="min-w-0 flex-1 space-y-xxs">
      <p className="text-body-m font-medium">{title}</p>
      <PurchaseEntry
        fallback={<p className="text-muted-foreground text-body-m">{inAppDescription}</p>}
      >
        <p className="text-muted-foreground text-body-m">{description}</p>
      </PurchaseEntry>
    </div>
    <PurchaseEntry>
      <Button
        size="sm"
        className="w-full shrink-0 @md/team:w-auto"
        render={<Link href={planUpgradeHref(plan)} />}
      >
        {actionLabel}
      </Button>
    </PurchaseEntry>
  </div>
);
