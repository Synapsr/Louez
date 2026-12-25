"use client";

import { useTranslations } from "next-intl";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import type { PaymentInstructions } from "@louez/types";

import { SettingsSection } from "@/components/dashboard/settings-section";
import type {
  LegacyStripeAccountView,
  StripeAccountMigrationOffer,
} from "@/lib/stripe/account-migration-core";
import type { StoreStripeAccountView } from "@/lib/stripe/store-account-view";

import { DepositsSection } from "./deposits-section";
import { OtherMeansSection } from "./other-means-section";
import { ProcessorInUseCard } from "./processor-in-use-card";
import { StripeAccountMigrationCard } from "./stripe-account-migration-card";
import { StripeBalanceCard } from "./stripe-balance-card";
import { StripeConnectCard } from "./stripe-connect-card";
import { StripeLegacyAccountCard } from "./stripe-legacy-account-card";
import { sortProcessors } from "./util.payment-processors";
import { PaymentFlowExplanation } from "./payment-flow-explanation";

export interface PaymentsContentProps {
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
  stripeOnboardingComplete: boolean;
  reservationMode: "payment" | "request";
  stripeConfigured: boolean;
  /** Louez's Stripe serves the store's country and currency: it is then the one recommended. */
  stripeOffered: boolean;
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
  /** Something could, where the store is, once connected (`offersOnlinePayments`). */
  onlinePaymentsOffered: boolean;
  /** The other processors it can open them with; null for a member who may not choose. */
  processors: PaymentProcessorsView | null;
}

export function PaymentsContent({
  stripeAccountId,
  stripeChargesEnabled,
  stripeOnboardingComplete,
  reservationMode,
  stripeConfigured,
  stripeOffered,
  defaultCurrency,
  account,
  migrationOffer,
  legacyAccounts,
  paymentInstructions,
  onlinePayments,
  onlinePaymentsOffered,
  processors,
}: PaymentsContentProps) {
  const tErrors = useTranslations("errors");
  const tPayments = useTranslations("dashboard.settings.payments");

  const { inUse = null, forStore = null } = processors ? sortProcessors(processors) : {};
  // Offered nowhere it opens no account; an account the store already has stays in sight.
  const showsStripe = stripeConfigured && (stripeOffered || stripeAccountId !== null);
  const inUseCard = inUse && processors && (
    <ProcessorInUseCard processor={inUse} currency={processors.currency} />
  );
  const otherMeans = (
    <OtherMeansSection
      title={
        inUse || showsStripe || !processors
          ? tPayments("processors.title")
          : tPayments(forStore?.length ? "processors.titleAlone" : "processors.listTitle")
      }
      processors={forStore}
      instructions={paymentInstructions}
    />
  );
  const deposits = processors && (
    <DepositsSection
      view={processors}
      payments={
        inUse
          ? { name: inUse.name, deposit: PROCESSOR_MANIFESTS[inUse.key].deposit }
          : stripeAccountId && stripeChargesEnabled
            ? { name: "Stripe", deposit: "hold" }
            : null
      }
    />
  );
  const flowExplanation = (
    // Setting a processor up is its own card's one button: the walkthrough
    // explains, without a second one.
    <PaymentFlowExplanation
      reservationMode={reservationMode}
      onlinePayments={onlinePayments}
      onlinePaymentsOffered={onlinePaymentsOffered || stripeAccountId !== null}
      stripeAccountConnected={!!stripeAccountId}
    />
  );

  // Louez has no Stripe of its own here: the store connects a processor with its key,
  // its Stripe account included.
  if (!stripeConfigured && processors) {
    return (
      <>
        {inUseCard}
        {otherMeans}
        {deposits}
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
        {otherMeans}
      </>
    );
  }

  return (
    <>
      {inUseCard}

      {migrationOffer && (
        <StripeAccountMigrationCard onboardingAccountId={migrationOffer.onboardingAccountId} />
      )}

      {showsStripe && (
        <StripeConnectCard
          stripeAccountId={stripeAccountId}
          stripeChargesEnabled={stripeChargesEnabled}
          stripeOnboardingComplete={stripeOnboardingComplete}
          dashboardOpenable={account.dashboardOpenable}
          reservationMode={reservationMode}
          defaultCurrency={defaultCurrency}
          finances={account.finances}
          shared={account.shared}
          recommended={stripeOffered}
          usedInstead={inUse?.name ?? null}
        />
      )}

      {legacyAccounts.map((account) => (
        <StripeLegacyAccountCard
          key={account.accountId}
          account={account}
          defaultCurrency={defaultCurrency}
        />
      ))}

      {otherMeans}

      {deposits}

      {flowExplanation}
    </>
  );
}
