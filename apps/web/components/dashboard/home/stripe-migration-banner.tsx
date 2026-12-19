"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Badge, Button, toastManager } from "@louez/ui";

import { dismissStripeMigrationBanner } from "@/app/(dashboard)/dashboard/settings/payments/actions";
import { useStartStripeAccountMigration } from "@/components/dashboard/stripe-account-migration/use-start-stripe-account-migration";
import { useStore } from "@/contexts/store-context";
import { useStripeAccountMigrationPromptViewed } from "@/components/dashboard/stripe-account-migration/use-stripe-account-migration-prompt-viewed";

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
  const [isDismissing, setIsDismissing] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useStripeAccountMigrationPromptViewed("dashboard_banner");

  const dismiss = async () => {
    setIsDismissing(true);
    try {
      const result = await dismissStripeMigrationBanner(storeId);
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
        return;
      }
      setDismissed(true);
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsDismissing(false);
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
          disabled={isDismissing}
          onDismiss={() => void dismiss()}
        />
      }
    />
  );
};
