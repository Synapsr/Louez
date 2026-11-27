"use client";

import { useTranslations } from "next-intl";

import { useStoreHasPermission } from "@/contexts/store-context";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

import { ReeentBannerAction } from "./reeent-banner-action";
import { HomeOfferTile } from "./home-offer-tile";
import { ReeentTileMark } from "./reeent-tile-mark";
import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";
import { reeentBannerTags } from "./util.reeent-banner-tags";

interface ReeentPaymentsBannerProps {
  state: PaymentsSetupState;
  /** reeent's home, the wordmark's link; null when the instance has none. */
  reeentUrl: string | null;
}

/**
 * For a store that signed up from reeent: reeent lists it only once Stripe
 * charges. One sentence per moment, one action — none while Stripe checks the
 * identity, since there is nothing to do but wait. Not dismissible: it is
 * what keeps the store off reeent.
 */
export const ReeentPaymentsBanner = ({ state, reeentUrl }: ReeentPaymentsBannerProps) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.home.reeentBanner");
  const { start, isPending } = useStartStripeOnboarding();
  const tags = reeentBannerTags(reeentUrl);

  if (state === "verifying") {
    return (
      <HomeOfferTile
        tone="waiting"
        mark={<ReeentTileMark badge="waiting" />}
        title={t.rich("verifying.title", tags)}
        text={t.rich("verifying.text", tags)}
        action={
          <span className="bg-badge-warning-background text-badge-warning-foreground inline-flex items-center gap-1.5 rounded-full py-1 ps-1.5 pe-2 text-[11px] leading-none font-extrabold">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {t("verifying.chip")} · {t("verifying.idle")}
          </span>
        }
      />
    );
  }

  return (
    <HomeOfferTile
      tone="reeent"
      mark={<ReeentTileMark />}
      title={t.rich(`${state}.title`, tags)}
      // "start" reads in one line; "resume" says what is left to do.
      text={state === "resume" ? t.rich("resume.text", tags) : undefined}
      action={
        canManage && (
          <ReeentBannerAction onClick={start} isPending={isPending}>
            {t(`${state}.action`)}
          </ReeentBannerAction>
        )
      }
    />
  );
};
