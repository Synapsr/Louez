"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  toastManager,
} from "@louez/ui";
import { ExternalLinkIcon, WalletIcon, WarningIcon } from "@louez/ui/icons";

import type { LegacyStripeAccountView } from "@/lib/stripe/account-migration-core";

import { getLegacyStripeDashboardUrl } from "./actions";
import { formatStripeAmount } from "./format-stripe-amount";

interface StripeLegacyAccountCardProps {
  account: LegacyStripeAccountView;
  defaultCurrency: string;
}

/**
 * An account the store left for its own Stripe account, shown while it still matters
 * (lib/stripe/account-migration-core.ts `isLegacyStripeAccountVisible`): the payments
 * taken on it are refunded from it. Its balance, available and pending, and its Stripe
 * space: an Express account's own, else its dashboard.
 */
export const StripeLegacyAccountCard = ({
  account,
  defaultCurrency,
}: StripeLegacyAccountCardProps) => {
  const locale = useLocale();
  const t = useTranslations("dashboard.stripeAccountMigration.legacy");
  const tPayments = useTranslations("dashboard.settings.payments");
  const tErrors = useTranslations("errors");
  const [isOpening, setIsOpening] = useState(false);

  const balances = account.balances?.length
    ? account.balances
    : [{ currency: defaultCurrency, availableAmount: 0, pendingAmount: 0 }];

  const open = async () => {
    setIsOpening(true);
    try {
      const result = await getLegacyStripeDashboardUrl(account.accountId);
      if (result.url) window.open(result.url, "_blank", "noopener");
      else {
        toastManager.add({
          title: tErrors((result.error ?? "errors.generic").replace("errors.", "")),
          type: "error",
        });
      }
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WalletIcon className="size-5 shrink-0" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {account.balances === null ? (
          <Alert variant="warning">
            <WarningIcon />
            <AlertDescription>{tPayments("finances.unavailable")}</AlertDescription>
          </Alert>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {(["available", "pending"] as const).map((kind) => (
              <div key={kind} className="bg-muted/32 rounded-xl border p-4">
                <p className="text-muted-foreground text-sm font-medium">
                  {tPayments(`finances.${kind}`)}
                </p>
                <div className="mt-1 space-y-1">
                  {balances.map((balance) => (
                    <p
                      key={`${kind}-${balance.currency}`}
                      className="text-xl font-semibold tracking-tight tabular-nums"
                    >
                      {formatStripeAmount(
                        kind === "available" ? balance.availableAmount : balance.pendingAmount,
                        balance.currency,
                        locale,
                      )}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <Button variant="outline" onClick={open} isPending={isOpening}>
          <ExternalLinkIcon className="mr-2 size-4" />
          {account.dashboardKind === "express" ? t("open") : tPayments("openDashboard")}
        </Button>
      </CardContent>
    </Card>
  );
};
