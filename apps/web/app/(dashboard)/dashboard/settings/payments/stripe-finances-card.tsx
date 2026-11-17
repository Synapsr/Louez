"use client";

import { useLocale, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

import type { ConnectedAccountFinances } from "@/lib/stripe/connected-account-finances";

import { StripePayoutList } from "./stripe-payout-list";
import { StripePayoutsDrawer } from "./stripe-payouts-drawer";

interface StripeFinancesCardProps {
  defaultCurrency: string;
  finances: ConnectedAccountFinances | null;
}

const formatStripeAmount = (amount: number, currency: string, locale: string) => {
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  });
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;

  return formatter.format(amount / 10 ** fractionDigits);
};

export const StripeFinancesCard = ({ defaultCurrency, finances }: StripeFinancesCardProps) => {
  const locale = useLocale();
  const t = useTranslations("dashboard.settings.payments.finances");

  const balances = finances?.balances.length
    ? finances.balances
    : [{ currency: defaultCurrency, availableAmount: 0, pendingAmount: 0 }];

  const amounts = (key: "availableAmount" | "pendingAmount") => (
    <div className="space-y-0.5 @md/section:text-end">
      {balances.map((balance) => (
        <p
          key={`${key}-${balance.currency}`}
          className="text-2xl font-semibold tracking-tight break-words tabular-nums"
        >
          {formatStripeAmount(balance[key], balance.currency, locale)}
        </p>
      ))}
    </div>
  );

  return (
    <SettingsSection title={t("title")} description={t("description")}>
      {!finances ? (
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
              <p className="text-muted-foreground text-sm">{t("noPayouts")}</p>
            ) : (
              <StripePayoutList payouts={finances.payouts} />
            )}
            <p className="text-muted-foreground max-w-prose text-sm">{t("paidHelp")}</p>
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
