"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Badge, Button, toastManager } from "@louez/ui";

import { useStartStripeAccountMigration } from "@/components/dashboard/stripe-account-migration/use-start-stripe-account-migration";
import { useStore } from "@/contexts/store-context";
import { useStripeAccountMigrationPromptViewed } from "@/components/dashboard/stripe-account-migration/use-stripe-account-migration-prompt-viewed";
import { apiErrorText } from "@/lib/orpc/errors";
import { stripeAccountMutations } from "@/lib/queries/stripe-account.queries";

import { HomeOfferDismiss } from "./home-offer-dismiss";
import { HomeOfferTile } from "./home-offer-tile";
import { StripeAccountVignette } from "./home-offer-vignettes";

interface StripeMigrationBannerProps {
  /** The store is onboarding its own account already: to resume. */
  onboarding: boolean;
}

/**
 * The home's discreet offer of a Stripe account of the store's own, on a store whose
 * account the platform manages (stripe-migration-banner-section.tsx). Closed, it stays
 * closed 30 days for the whole store; the payment settings keep offering it.
 */
export const StripeMigrationBanner = ({ onboarding }: StripeMigrationBannerProps) => {
  const t = useTranslations("dashboard.stripeAccountMigration");
  const tErrors = useTranslations("errors");
  const { storeId } = useStore();
  const migration = useStartStripeAccountMigration("dashboard_banner");
  const router = useRouter();
  const banner = useMutation(stripeAccountMutations.dismissMigrationBanner());
  const [dismissed, setDismissed] = useState(false);
  useStripeAccountMigrationPromptViewed("dashboard_banner");

  const dismiss = async () => {
    try {
      await banner.mutateAsync({ storeId });
      setDismissed(true);
      router.refresh();
    } catch (error) {
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });
    }
  };

  if (dismissed) return null;

  return (
    <HomeOfferTile
      tone="reeent"
      vignette={<StripeAccountVignette />}
      eyebrow={onboarding ? <Badge variant="expired">{t("onboardingStatus")}</Badge> : undefined}
      title={t("title")}
      text={t("description")}
      actions={
        <Button size="sm" onClick={migration.start} isPending={migration.isPending}>
          {onboarding ? t("resume") : t("start")}
        </Button>
      }
      dismiss={
        <HomeOfferDismiss
          label={t("dismiss")}
          disabled={banner.isPending}
          onDismiss={() => void dismiss()}
        />
      }
    />
  );
};
