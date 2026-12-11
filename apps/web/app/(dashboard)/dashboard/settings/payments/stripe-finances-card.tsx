"use client";

import { useLocale, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import { InfoCircleIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

import type { ConnectedAccountFinances } from "@/lib/stripe/connected-account-finances";

import { formatStripeAmount } from "./format-stripe-amount";
import { StripePayoutList } from "./stripe-payout-list";
import { StripePayoutsDrawer } from "./stripe-payouts-drawer";

interface StripeFinancesCardProps {
  defaultCurrency: string;
  finances: ConnectedAccountFinances | null;
  /**
   * Other stores the member does not manage share the account: its balance and payouts,
   * the whole account's, are not shown.
   */
  shared: boolean;
}

export const StripeFinancesCard = ({
  defaultCurrency,
  finances,
  shared,
}: StripeFinancesCardProps) => {
  const locale = useLocale();
  const t = useTranslations("dashboard.settings.payments.finances");
  const tPayments = useTranslations("dashboard.settings.payments");

  const balances = finances?.balances.length
    ? finances.balances
    : [{ currency: defaultCurrency, availableAmount: 0, pendingAmount: 0 }];

  const amounts = (key: "availableAmount" | "pendingAmount") => (
    <div className="space-y-xxs @md/section:text-end">
      {balances.map((balance) => (
        <p
          key={`${key}-${balance.currency}`}
          className="text-body-xxl font-heavy break-words tabular-nums"
        >
          {formatStripeAmount(balance[key], balance.currency, locale)}
        </p>
      ))}
    </div>
  );

  return (
    <SettingsSection title={t("title")} description={t("description")}>
      {shared ? (
        <Alert variant="info">
          <InfoCircleIcon />
          <AlertDescription>{tPayments("sharedAccount")}</AlertDescription>
        </Alert>
      ) : !finances ? (
        <Alert variant="warning">
          <WarningIcon />
          <AlertDescription>{t("unavailable")}</AlertDescription>
        </Alert>
      ) : (
        <>
          <SettingsRow
            label={t("available")}
            description={t("availableHelp")}
            control={amounts("availableAmount")}
          />
          <SettingsRow
            label={t("pending")}
            description={t("pendingHelp")}
            control={amounts("pendingAmount")}
          />
          <SettingsRow layout="stack" label={t("payoutsTitle")} description={t("payoutsDescription")}>
            {finances.payouts.length === 0 ? (
              <p className="text-muted-foreground text-body-m">{t("noPayouts")}</p>
            ) : (
              <StripePayoutList payouts={finances.payouts} />
            )}
            <p className="text-muted-foreground max-w-prose text-body-m">{t("paidHelp")}</p>
            {finances.payoutsNextCursor ? (
              <StripePayoutsDrawer
                initialPage={{
                  items: finances.payouts,
                  nextCursor: finances.payoutsNextCursor,
                }}
              />
            ) : null}
          </SettingsRow>
        </>
      )}
    </SettingsSection>
  );
};
