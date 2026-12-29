"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

import { HomeOfferTile } from "./home-offer-tile";
import { ReeentPaymentsVignette, ReeentWaitingVignette } from "./home-offer-vignettes";
import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";
import { reeentBannerTags } from "./util.reeent-banner-tags";

interface ReeentPaymentsBannerProps {
  /** Never `choose`: reeent lists a store on Stripe only. */
  state: Exclude<PaymentsSetupState, "choose">;
  /** reeent's home, the logo's link; null when the instance has none. */
  reeentUrl: string | null;
}

/**
 * For a store that signed up from reeent: reeent lists it only once Stripe
 * charges. One title and one line per moment, its button, and the payment
 * settings beside it (prod's card). While Stripe checks the identity, the
 * button reads « Continuer la configuration Stripe »: Stripe may ask for more
 * after the form. Not dismissible: it is what keeps the store off reeent.
 */
export const ReeentPaymentsBanner = ({ state, reeentUrl }: ReeentPaymentsBannerProps) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.home.reeentBanner");
  const tStripe = useTranslations("dashboard.home.reeentStripe");
  const { start, isPending } = useStartStripeOnboarding();
  const tags = reeentBannerTags(reeentUrl);
  const lineTags = reeentBannerTags(reeentUrl, { inLine: true });

  const verifying = state === "verifying";
  const actions = (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground"
        render={<Link href="/dashboard/settings/payments" />}
      >
        {tStripe("paymentSettings")}
      </Button>
      {canManage && (
        <Button size="sm" onClick={start} isPending={isPending}>
          {verifying ? tStripe("continueSetup") : t(`${state}.action`)}
        </Button>
      )}
    </>
  );

  return (
    <HomeOfferTile
      tone="reeent"
      vignette={verifying ? <ReeentWaitingVignette /> : <ReeentPaymentsVignette />}
      title={t.rich(`${state}.title`, tags)}
      text={t.rich(`${state}.text`, lineTags)}
      actions={actions}
    />
  );
};
