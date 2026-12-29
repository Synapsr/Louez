"use client";

import { useTranslations } from "next-intl";

import type { PaymentInstructions } from "@louez/types";

import { SettingsSection } from "@/components/dashboard/settings-section";
import type {
  LegacyStripeAccountView,
  StripeAccountMigrationOffer,
} from "@/lib/stripe/account-migration-core";
import type { StoreStripeAccountView } from "@/lib/stripe/store-account-view";

import { StripeAccountMigrationCard } from "./stripe-account-migration-card";
import { StripeBalanceCard } from "./stripe-balance-card";
import { StripeConnectCard } from "./stripe-connect-card";
import { StripeLegacyAccountCard } from "./stripe-legacy-account-card";
import { PaymentFlowExplanation } from "./payment-flow-explanation";
import { PaymentInstructionsForm } from "./payment-instructions-form";

export interface PaymentsContentProps {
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
  /** How customers pay the store outside online payment, as it wrote it. */
  paymentInstructions: PaymentInstructions | null;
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
  paymentInstructions,
}: PaymentsContentProps) {
  const tErrors = useTranslations("errors");
  const tPayments = useTranslations("dashboard.settings.payments");

  // Instance has no Stripe keys: online payments cannot be enabled from the
  // dashboard, so say it instead of offering a connect flow that would fail.
  if (!stripeConfigured) {
    return (
      <>
        <SettingsSection>
          <div className="grid min-w-0 gap-xl @lg/section:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] @lg/section:items-center @lg/section:gap-xxl">
            <StripeBalanceCard tone="muted" />
            <div className="min-w-0 space-y-xs">
              <h3 className="text-body-l font-heavy">{tPayments("stripeConnect")}</h3>
              <p className="text-muted-foreground max-w-prose text-body-m">
                {tErrors("stripeNotConfigured")}
              </p>
            </div>
          </div>
        </SettingsSection>
        <PaymentInstructionsForm instructions={paymentInstructions} />
      </>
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
        reservationMode={reservationMode}
        defaultCurrency={defaultCurrency}
        finances={account.finances}
        shared={account.shared}
      />

      {legacyAccounts.map((account) => (
        <StripeLegacyAccountCard
          key={account.accountId}
          account={account}
          defaultCurrency={defaultCurrency}
        />
      ))}

      <PaymentInstructionsForm instructions={paymentInstructions} />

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
