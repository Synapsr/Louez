"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import Link from "next/link";

import { useFormatter, useTranslations } from "next-intl";

import { useInstanceConfig } from "@/components/instance-provider";
import { useStoreHasPermission } from "@/contexts/store-context";
import { accountMutations } from "@/lib/queries/account.queries";

import { ReeentBannerAction } from "./reeent-banner-action";
import { HomeOfferDismiss } from "./home-offer-dismiss";
import { HomeOfferTile } from "./home-offer-tile";
import { ReeentTileMark } from "./reeent-tile-mark";

interface ReeentOfferBannerProps {
  /** Seats still open in the reeent launch cohort. */
  remaining: number;
}

/**
 * The home's invitation to claim a reeent launch seat, as an offer tile in
 * reeent's colours, with the words of the sales channels page's offer. The
 * home shows it only to a store that can still claim one (`canClaimLaunchSeat`):
 * the member badge stays in Settings → Sales channels. Closed for good by the
 * user.
 */
export const ReeentOfferBanner = ({ remaining }: ReeentOfferBannerProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.cohort");
  const tBanner = useTranslations("dashboard.home.reeentBanner");
  const format = useFormatter();
  const canManage = useStoreHasPermission("manage_settings");
  const { billingEnabled } = useInstanceConfig();
  const [closedNow, setClosedNow] = useState(false);
  const dismissal = useMutation(accountMutations.dismissNotice());

  if (!billingEnabled || closedNow || remaining <= 0) return null;

  return (
    <HomeOfferTile
      tone="reeent"
      mark={<ReeentTileMark />}
      title={t("incentiveBadge")}
      text={t("incentiveLine", { remaining: format.number(remaining) })}
      action={
        canManage && (
          <ReeentBannerAction render={<Link href="/dashboard/settings/marketplace" />}>
            {tBanner("seats.action")}
          </ReeentBannerAction>
        )
      }
      dismiss={
        <HomeOfferDismiss
          label={t("dismiss")}
          onDismiss={() => {
            // Hidden at once; a failed save only means it shows again next visit.
            setClosedNow(true);
            dismissal.mutate({ noticeId: "reeent-cohort-seats" });
          }}
        />
      }
    />
  );
};
