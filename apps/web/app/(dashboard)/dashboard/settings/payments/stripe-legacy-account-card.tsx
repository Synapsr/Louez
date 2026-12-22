"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { ExternalLinkIcon, InfoCircleIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";

import type { LegacyStripeAccountView } from "@/lib/stripe/account-migration-core";
import { apiErrorText } from "@/lib/orpc/errors";
import { stripeAccountMutations } from "@/lib/queries/stripe-account.queries";
import { openPendingTab } from "@/lib/utils/util.pending-tab";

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
  const dashboard = useMutation(stripeAccountMutations.openLegacyDashboard());

  const balances = account.balances?.length
    ? account.balances
    : [{ currency: defaultCurrency, availableAmount: 0, pendingAmount: 0 }];

  const open = async () => {
    const tab = openPendingTab();
    try {
      const { url } = await dashboard.mutateAsync({ accountId: account.accountId });
      tab.go(url);
    } catch (error) {
      tab.close();
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });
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
            <Button variant="outline" onClick={open} isPending={dashboard.isPending}>
              <ExternalLinkIcon data-slot="icon" />
              {account.dashboardKind === "express" ? t("open") : tPayments("openDashboard")}
            </Button>
          )}
        </div>
      </div>
    </SettingsSection>
  );
};
