"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { ExternalLinkIcon, InfoCircleIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";

import type { LegacyStripeAccountView } from "@/lib/stripe/account-migration-core";
import { openPendingTab } from "@/lib/utils/util.pending-tab";

import { getLegacyStripeDashboardUrl } from "./actions";
import { StripeBalanceCard } from "./stripe-balance-card";

interface StripeLegacyAccountCardProps {
  account: LegacyStripeAccountView;
  defaultCurrency: string;
}

/**
 * An account the store left for its own Stripe account, shown while it still matters
 * (lib/stripe/account-migration-core.ts `isLegacyStripeAccountVisible`): the payments
 * taken on it are refunded from it. Its balance, available and pending, and its Stripe
 * space: an Express account's own, else its dashboard, opened in a new tab; none for an
 * account Stripe gives no dashboard. An account other stores the member does not manage
 * share shows neither (`shared`).
 */
export const StripeLegacyAccountCard = ({
  account,
  defaultCurrency,
}: StripeLegacyAccountCardProps) => {
  const t = useTranslations("dashboard.stripeAccountMigration.legacy");
  const tPayments = useTranslations("dashboard.settings.payments");
  const tErrors = useTranslations("errors");
  const [isOpening, setIsOpening] = useState(false);

  const balances = account.balances?.length
    ? account.balances
    : [{ currency: defaultCurrency, availableAmount: 0, pendingAmount: 0 }];

  const open = async () => {
    const tab = openPendingTab();
    setIsOpening(true);
    try {
      const result = await getLegacyStripeDashboardUrl(account.accountId);
      if (result.url) tab.go(result.url);
      else {
        tab.close();
        toastManager.add({
          title: tErrors((result.error ?? "errors.generic").replace("errors.", "")),
          type: "error",
        });
      }
    } catch {
      tab.close();
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsOpening(false);
    }
  };

  // The same layout as the store's own account, its card in grey: money that
  // still sits there, but no longer the store's way of being paid.
  return (
    <SettingsSection>
      <div className="grid min-w-0 gap-xl @lg/section:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] @lg/section:items-center @lg/section:gap-xxl">
        <StripeBalanceCard
          tone="muted"
          balances={account.shared || account.balances === null ? null : balances}
        />
        <div className="min-w-0 space-y-l">
          <div className="space-y-xs">
            <h3 className="text-body-l font-heavy">{t("title")}</h3>
            <p className="text-muted-foreground max-w-prose text-body-m">{t("description")}</p>
          </div>
          {(account.shared || account.balances === null) && (
            <p className="text-muted-foreground flex max-w-prose items-start gap-s text-body-s">
              {account.shared ? (
                <InfoCircleIcon className="text-info-ink mt-xxs size-4 shrink-0" />
              ) : (
                <WarningIcon className="text-warning-ink mt-xxs size-4 shrink-0" />
              )}
              {account.shared ? tPayments("sharedAccount") : tPayments("finances.unavailable")}
            </p>
          )}
          {!account.shared && account.dashboardKind !== "none" && (
            <Button variant="outline" onClick={open} isPending={isOpening}>
              <ExternalLinkIcon data-slot="icon" />
              {account.dashboardKind === "express" ? t("open") : tPayments("openDashboard")}
            </Button>
          )}
        </div>
      </div>
    </SettingsSection>
  );
};
