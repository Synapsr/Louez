"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import Link from "next/link";

import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { useInstanceConfig } from "@/components/instance-provider";
import { useStoreHasPermission } from "@/contexts/store-context";
import { accountMutations } from "@/lib/queries/account.queries";

import { HomeOfferDismiss } from "./home-offer-dismiss";
import { HomeOfferTile } from "./home-offer-tile";
import { ReeentSeatsVignette } from "./home-offer-vignettes";
import { reeentBannerTags } from "./util.reeent-banner-tags";

interface ReeentOfferBannerProps {
  /** Seats still open in the reeent launch cohort. */
  remaining: number;
}

/**
 * The home's invitation to claim a reeent launch seat, as an offer tile in
 * reeent's colours: what reeent is, then the launch offer and the seats still
 * open. The home shows it only to a store that can still claim one
 * (`canClaimLaunchSeat`): the member badge stays in Settings → Sales channels.
 * Closed for good by the user.
 */
export const ReeentOfferBanner = ({ remaining }: ReeentOfferBannerProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.cohort");
  // reeent's name styled as in its other tiles, not a link: the button goes to reeent's settings.
  const tags = reeentBannerTags(null);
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
      vignette={<ReeentSeatsVignette remaining={remaining} />}
      title={tBanner.rich("seats.title", tags)}
      text={tBanner("seats.text", { remaining: format.number(remaining) })}
      actions={
        canManage && (
          <Button size="sm" render={<Link href="/dashboard/settings/marketplace" />}>
            {tBanner("seats.action")}
          </Button>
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
