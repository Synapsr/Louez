"use client";

import { useTranslations } from "next-intl";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import type { PaymentInstructions } from "@louez/types";

import { SettingsSection } from "@/components/dashboard/settings-section";
import type {
  LegacyStripeAccountView,
  StripeAccountMigrationOffer,
} from "@/lib/stripe/account-migration-core";
import type { StoreStripeAccountView } from "@/lib/stripe/store-account-view";

import { PaymentProcessorsSection } from "./payment-processors-section";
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
  /** Businesses of the store's country can open a Stripe account: Louez then recommends it. */
  stripeInCountry: boolean;
  defaultCurrency: string;
  /** The store's active account: its finances and dashboard, when the member may see them. */
  account: StoreStripeAccountView;
  /** The offer of the store's own Stripe account; null when the member is offered none. */
  migrationOffer: StripeAccountMigrationOffer | null;
  /** The accounts the store left that still matter (money, refunds, holds, disputes). */
  legacyAccounts: readonly LegacyStripeAccountView[];
  /** How customers pay the store outside online payment, as it wrote it. */
  paymentInstructions: PaymentInstructions | null;
  /** Something opens the store's online payments now (`canTakeOnlinePayments`). */
  onlinePayments: boolean;
  /** The other processors it can open them with; null for a member who may not choose. */
  processors: PaymentProcessorsView | null;
  storeUrl: string;
  /** This instance bills its stores a commission. */
  billed: boolean;
  /** Louez's team reads the requests this instance sends. */
  canRequest: boolean;
}

export function PaymentsContent({
  stripeAccountId,
  stripeChargesEnabled,
  stripeOnboardingComplete,
  reservationMode,
  stripeConfigured,
  stripeInCountry,
  defaultCurrency,
  account,
  migrationOffer,
  legacyAccounts,
  paymentInstructions,
  onlinePayments,
  processors,
  storeUrl,
  billed,
  canRequest,
}: PaymentsContentProps) {
  const tErrors = useTranslations("errors");
  const tPayments = useTranslations("dashboard.settings.payments");

  const processorsSection = processors && (
    <PaymentProcessorsSection
      view={processors}
      besideStripe={stripeConfigured}
      storeUrl={storeUrl}
      billed={billed}
      canRequest={canRequest}
    />
  );
  const flowExplanation = (
    // Setting a processor up is its own card's one button: the walkthrough
    // explains, without a second one.
    <PaymentFlowExplanation
      reservationMode={reservationMode}
      onlinePayments={onlinePayments}
      stripeAccountConnected={!!stripeAccountId}
    />
  );

  // Louez has no Stripe of its own here: the store connects a processor with its key,
  // its Stripe account included.
  if (!stripeConfigured && processorsSection) {
    return (
      <>
        {processorsSection}
        <PaymentInstructionsForm instructions={paymentInstructions} />
        {onlinePayments && flowExplanation}
      </>
    );
  }

  // Nor may this member connect one: say it instead of offering what would fail.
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
        recommended={stripeInCountry}
        usedInstead={
          processors?.processors.find(({ key }) => key === processors.chosen)?.name ?? null
        }
      />

      {legacyAccounts.map((account) => (
        <StripeLegacyAccountCard
          key={account.accountId}
          account={account}
          defaultCurrency={defaultCurrency}
        />
      ))}

      {processorsSection}

      <PaymentInstructionsForm instructions={paymentInstructions} />

      {flowExplanation}
    </>
  );
}
