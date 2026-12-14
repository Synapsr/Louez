"use client";

import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { useInstanceConfig } from "@/components/instance-provider";
import { ReeentSymbol } from "@/components/shared/reeent-symbol";

export interface MarketplaceCohortNoticeProps {
  /** ISO date once the store joined the launch cohort, null otherwise. */
  lifetimeFeeWaiverAt: string | null;
  cohortRank: number | null;
  /** Seats still available in the launch cohort. */
  remaining: number;
  className?: string;
}

/**
 * "Offre reeent à vie" on the sales channels page, where it can always be found, as a
 * warm strip led by a large « 0 € » with reeent's r in its corner.
 *
 * Two states, never both: a store already in the launch cohort keeps its membership
 * and rank for good; a store outside it sees the remaining seats — and nothing at all
 * once the cohort is full, because there is no longer anything to promise.
 * The home only ever invites to claim a seat (`LaunchSeatsOffer`), never shows the membership.
 */
export const MarketplaceCohortNotice = ({
  lifetimeFeeWaiverAt,
  cohortRank,
  remaining,
  className,
}: MarketplaceCohortNoticeProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.cohort");
  const format = useFormatter();
  // The waiver is a billing promise: nothing to show when the instance does not bill.
  const { billingEnabled } = useInstanceConfig();

  if (!billingEnabled) return null;

  const isMember = lifetimeFeeWaiverAt !== null;
  if (!isMember && remaining <= 0) return null;

  const title = isMember ? t("memberTitle") : t("incentiveBadge");
  const rank = cohortRank !== null ? t("memberRank", { rank: format.number(cohortRank) }) : null;
  const detail = isMember ? rank : t("incentiveLine", { remaining: format.number(remaining) });

  return (
    <div
      className={cn(
        "bg-lueur-50 ring-lueur-100 dark:bg-lueur-500/10 dark:ring-lueur-500/20 relative flex items-center gap-4 overflow-hidden rounded-[12px] p-3.5 ring-1 ring-inset sm:px-[18px] sm:py-4",
        className,
      )}
    >
      <span className="font-urbanist text-lueur-600 dark:text-lueur-400 flex-none text-[26px] leading-none font-[650] tracking-[-0.03em] sm:text-[30px]">
        {format.number(0, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}
      </span>
      {/* Kept clear of the r, which stands in the strip's right end. */}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 pe-11 leading-[normal] sm:pe-24">
        <span className="text-sm leading-[normal] font-semibold sm:text-[14.5px]">{title}</span>
        {detail ? (
          // The seats line is written to follow a badge: it starts lowercase.
          <span className="text-foreground/70 text-[13px] first-letter:uppercase">{detail}</span>
        ) : null}
      </span>
      <ReeentSymbol className="pointer-events-none absolute top-1/2 -right-[18px] size-24 -translate-y-1/2 opacity-90 sm:size-[120px]" />
    </div>
  );
};
