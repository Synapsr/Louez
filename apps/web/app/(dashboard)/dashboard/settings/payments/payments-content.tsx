"use client";

import { useTranslations } from "next-intl";

import { SettingsSection } from "@/components/dashboard/settings-section";
import type {
  LegacyStripeAccountView,
  StripeAccountMigrationOffer,
} from "@/lib/stripe/account-migration-core";
import type { StoreStripeAccountView } from "@/lib/stripe/store-account-view";

import { StripeAccountMigrationCard } from "./stripe-account-migration-card";
import { StripeConnectCard } from "./stripe-connect-card";
import { StripeLegacyAccountCard } from "./stripe-legacy-account-card";
import { StripeFinancesCard } from "./stripe-finances-card";
import { PaymentFlowExplanation } from "./payment-flow-explanation";

interface PaymentsContentProps {
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
  stripeOnboardingComplete: boolean;
  reservationMode: "payment" | "request";
  stripeConfigured: boolean;
  defaultCurrency: string;
  /** The store's active account: its finances and dashboard, when the member may see them. */
  account: StoreStripeAccountView;
  /** The offer of the store's own Stripe account; null when the member is offered none. */
  migrationOffer: StripeAccountMigrationOffer | null;
  /** The accounts the store left that still matter (money, refunds, holds, disputes). */
  legacyAccounts: readonly LegacyStripeAccountView[];
}

export function PaymentsContent({
  stripeAccountId,
  stripeChargesEnabled,
  stripeOnboardingComplete,
  reservationMode,
  stripeConfigured,
  defaultCurrency,
  account,
  migrationOffer,
  legacyAccounts,
}: PaymentsContentProps) {
  const tErrors = useTranslations("errors");

  // Instance has no Stripe keys: online payments cannot be enabled from the
  // dashboard, so say it instead of offering a connect flow that would fail.
  if (!stripeConfigured) {
    return (
      <SettingsSection>
        <p className="text-muted-foreground text-body-m">{tErrors("stripeNotConfigured")}</p>
      </SettingsSection>
    );
  }

  return (
    <>
      {migrationOffer && (
        <StripeAccountMigrationCard onboardingAccountId={migrationOffer.onboardingAccountId} />
      )}

      <StripeConnectCard
        stripeAccountId={stripeAccountId}
        stripeChargesEnabled={stripeChargesEnabled}
        stripeOnboardingComplete={stripeOnboardingComplete}
        dashboardOpenable={account.dashboardOpenable}
      />

      {stripeChargesEnabled && stripeOnboardingComplete ? (
        <StripeFinancesCard
          defaultCurrency={defaultCurrency}
          finances={account.finances}
          shared={account.shared}
        />
      ) : null}

      {legacyAccounts.map((account) => (
        <StripeLegacyAccountCard
          key={account.accountId}
          account={account}
          defaultCurrency={defaultCurrency}
        />
      ))}

      {/* Setting Stripe up is the Stripe card's one button: the walkthrough
          below explains, without a second one. */}
      <PaymentFlowExplanation
        reservationMode={reservationMode}
        stripeChargesEnabled={stripeChargesEnabled}
        stripeAccountConnected={!!stripeAccountId}
      />
    </>
  );
}
