"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";

import { Badge, Button, toastManager } from "@louez/ui";

import { dismissStripeMigrationBanner } from "@/app/(dashboard)/dashboard/settings/payments/actions";
import { useStartStripeAccountMigration } from "@/components/dashboard/stripe-account-migration/use-start-stripe-account-migration";
import { useStore } from "@/contexts/store-context";
import { useStripeAccountMigrationPromptViewed } from "@/components/dashboard/stripe-account-migration/use-stripe-account-migration-prompt-viewed";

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
    <div className="bg-muted/40 ring-border rounded-xl p-4 ring-1 ring-inset">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">{t("title")}</p>
            {onboarding && <Badge variant="expired">{t("onboardingStatus")}</Badge>}
          </div>
          <p className="text-muted-foreground text-sm">{t("description")}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={dismiss}
          disabled={isDismissing}
          aria-label={t("dismiss")}
          title={t("dismiss")}
          className="text-muted-foreground -my-1 shrink-0"
        >
          <X />
        </Button>
      </div>
      <div className="mt-3">
        <Button size="sm" onClick={migration.start} isPending={migration.isPending}>
          {onboarding ? t("resume") : t("start")}
        </Button>
      </div>
    </div>
  );
};
