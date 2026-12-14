"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { RewardIcon } from "@louez/ui/icons";

import { useInstanceConfig } from "@/components/instance-provider";

import { LaunchSeatsOffer } from "./launch-seats-offer";

export interface MarketplaceCohortNoticeProps {
  /** ISO date once the store joined the launch cohort, null otherwise. */
  lifetimeFeeWaiverAt: string | null;
  /** Seats still available in the launch cohort. */
  remaining: number;
  className?: string;
}

/**
 * "Offre reeent à vie" on the sales channels page, where it can always be found.
 *
 * Two states, never both: a store already in the launch cohort keeps a small
 * badge for good beside reeent's name (`MarketplaceLifetimeBadge`); a store
 * outside it sees the remaining seats — and nothing at all once the cohort is
 * full, because there is no longer anything to promise. The home only ever
 * invites to claim a seat (`LaunchSeatsOffer`), never shows the badge.
 */
export const MarketplaceCohortNotice = ({
  lifetimeFeeWaiverAt,
  remaining,
  className,
}: MarketplaceCohortNoticeProps) => {
  // The waiver is a billing promise: nothing to show when the instance does not bill.
  const { billingEnabled } = useInstanceConfig();

  if (!billingEnabled || lifetimeFeeWaiverAt) return null;

  return <LaunchSeatsOffer remaining={remaining} className={className} />;
};

/**
 * The earned waiver, as a badge beside reeent's name: a perk to notice, not a
 * card to read. Its full wording and the store's seat show on hover.
 */
export const MarketplaceLifetimeBadge = ({
  lifetimeFeeWaiverAt,
  cohortRank,
}: {
  /** ISO date once the store joined the launch cohort, null otherwise. */
  lifetimeFeeWaiverAt: string | null;
  cohortRank: number | null;
}) => {
  const t = useTranslations("dashboard.settings.salesChannels.cohort");
  const format = useFormatter();
  const { billingEnabled } = useInstanceConfig();

  if (!billingEnabled || !lifetimeFeeWaiverAt) return null;

  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant="default" className="gap-xs" />}>
        <RewardIcon className="size-3.5" aria-hidden />
        {t("lifetimeBadge")}
      </TooltipTrigger>
      <TooltipContent>
        <div className="max-w-[260px] space-y-xxs text-body-s">
          <p className="font-medium">{t("memberTitle")}</p>
          {cohortRank !== null && (
            <p>{t("memberRank", { rank: format.number(cohortRank) })}</p>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
};
