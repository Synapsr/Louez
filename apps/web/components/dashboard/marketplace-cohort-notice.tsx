"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { RewardIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useInstanceConfig } from "@/components/instance-provider";
import { ReeentSymbol } from "@/components/shared/reeent-symbol";

export interface MarketplaceCohortNoticeProps {
  /** ISO date once the store joined the launch cohort, null otherwise. */
  lifetimeFeeWaiverAt: string | null;
  /** Seats still available in the launch cohort. */
  remaining: number;
  className?: string;
}

/**
 * "Offre de lancement" on the sales channels page, where it can always be found, as a
 * warm strip led by a large « 0 € » with reeent's r in its corner.
 *
 * Two states, never both: a store already in the launch cohort keeps a small
 * badge for good beside reeent's name (`MarketplaceLifetimeBadge`); a store
 * outside it sees the remaining seats — and nothing at all once the cohort is
 * full, because there is no longer anything to promise. The home only ever
 * invites to claim a seat (`ReeentOfferBanner`), never shows the badge.
 */
export const MarketplaceCohortNotice = ({
  lifetimeFeeWaiverAt,
  remaining,
  className,
}: MarketplaceCohortNoticeProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.cohort");
  const format = useFormatter();
  // The waiver is a billing promise: nothing to show when the instance does not bill.
  const { billingEnabled } = useInstanceConfig();

  if (!billingEnabled || lifetimeFeeWaiverAt || remaining <= 0) return null;

  return (
    <div
      className={cn(
        "bg-lueur-50 ring-lueur-100 dark:bg-lueur-500/10 dark:ring-lueur-500/20 relative flex items-center gap-xl overflow-hidden corner-l p-3.5 ring-1 ring-inset sm:px-[18px] sm:py-4",
        className,
      )}
    >
      <span className="font-urbanist text-lueur-600 dark:text-lueur-400 flex-none text-[26px] leading-none font-[650] tracking-[-0.03em] sm:text-[30px]">
        {format.number(0, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}
      </span>
      {/* Kept clear of the r, which stands in the strip's right end. */}
      <span className="flex min-w-0 flex-1 flex-col gap-xxs pe-11 leading-[normal] sm:pe-24">
        <span className="text-body-m leading-[normal] font-semibold sm:text-[14.5px]">
          {t("incentiveBadge")}
        </span>
        {/* The seats line is written to follow a badge: it starts lowercase. */}
        <span className="text-foreground/70 text-[13px] first-letter:uppercase">
          {t("incentiveLine", { remaining: format.number(remaining) })}
        </span>
      </span>
      <ReeentSymbol className="pointer-events-none absolute top-1/2 -right-[18px] size-24 -translate-y-1/2 opacity-90 sm:size-[120px]" />
    </div>
  );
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
          {cohortRank !== null && <p>{t("memberRank", { rank: format.number(cohortRank) })}</p>}
        </div>
      </TooltipContent>
    </Tooltip>
  );
};
