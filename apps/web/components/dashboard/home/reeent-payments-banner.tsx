"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

import { HomeOfferTile } from "./home-offer-tile";
import { ReeentPaymentsVignette, ReeentWaitingVignette } from "./home-offer-vignettes";
import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";
import { reeentBannerTags } from "./util.reeent-banner-tags";

interface ReeentPaymentsBannerProps {
  state: PaymentsSetupState;
  /** reeent's home, the wordmark's link; null when the instance has none. */
  reeentUrl: string | null;
}

/**
 * For a store that signed up from reeent: reeent lists it only once Stripe
 * charges. One title and one line per moment, and its button — none while
 * Stripe checks the identity, since there is nothing to do but wait. Not
 * dismissible: it is what keeps the store off reeent.
 */
export const ReeentPaymentsBanner = ({ state, reeentUrl }: ReeentPaymentsBannerProps) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.home.reeentBanner");
  const { start, isPending } = useStartStripeOnboarding();
  const tags = reeentBannerTags(reeentUrl);
  const lineTags = reeentBannerTags(reeentUrl, { inLine: true });

  if (state === "verifying") {
    return (
      <HomeOfferTile
        tone="reeent"
        vignette={<ReeentWaitingVignette />}
        title={t.rich("verifying.title", tags)}
        text={t.rich("verifying.text", lineTags)}
      />
    );
  }

  return (
    <HomeOfferTile
      tone="reeent"
      vignette={<ReeentPaymentsVignette />}
      title={t.rich(`${state}.title`, tags)}
      text={t.rich(`${state}.text`, lineTags)}
      actions={
        canManage && (
          <Button size="sm" onClick={start} isPending={isPending}>
            {t(`${state}.action`)}
          </Button>
        )
      }
    />
  );
};
