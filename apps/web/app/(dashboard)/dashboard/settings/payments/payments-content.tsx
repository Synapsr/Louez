"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toastManager } from "@louez/ui";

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
import { startStripeOnboarding } from "./actions";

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
  const [isConnecting, setIsConnecting] = useState(false);
  const tErrors = useTranslations("errors");

  const handleConnectStripe = async () => {
    setIsConnecting(true);
    try {
      const result = await startStripeOnboarding();
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
      } else if (result.url) {
        window.location.href = result.url;
      }
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsConnecting(false);
    }
  };

  // Instance has no Stripe keys: online payments cannot be enabled from the
  // dashboard, so say it instead of offering a connect flow that would fail.
  if (!stripeConfigured) {
    return (
      <div className="text-muted-foreground rounded-lg border border-dashed p-6 text-sm">
        {tErrors("stripeNotConfigured")}
      </div>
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

      <PaymentFlowExplanation
        reservationMode={reservationMode}
        stripeChargesEnabled={stripeChargesEnabled}
        onConnectStripe={handleConnectStripe}
        isConnecting={isConnecting}
      />
    </>
  );
}
