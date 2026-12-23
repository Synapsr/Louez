import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { getDashboardKind, type StripeDashboardKind } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";

import { canTakeOnlinePayments } from "@louez/payments/collector";
import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";

import { apiPorts } from "@/lib/api/ports";
import { serverApi } from "@/lib/api/server-api";
import { isBillingEnabled } from "@/lib/billing/mode";
import { log } from "@/lib/evlog";
import { isSelfHosted } from "@/lib/hosting";
import {
  getStripeAccountAccess,
  getStripeAccountMigrationOffer,
  getVisibleLegacyStripeAccounts,
} from "@/lib/stripe/account-migration";
import { isConnectConfigured } from "@/lib/stripe/client";
import { readStoreStripeAccountView } from "@/lib/stripe/store-account-view";
import {
  getConnectedAccountFinances,
  type ConnectedAccountFinances,
} from "@/lib/stripe/connected-account-finances";
import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { PaymentsContent } from "./payments-content";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function PaymentsSettingsPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const t = await getTranslations("dashboard.settings");
  const reservationMode = store.settings?.reservationMode ?? "request";
  const stripeConfigured = isConnectConfigured();
  const readFinances = async (accountId: string): Promise<ConnectedAccountFinances | null> => {
    try {
      return await getConnectedAccountFinances(accountId);
    } catch (error) {
      log.error(
        "payments",
        `failed to retrieve connected account finances: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  };
  const stripeClient = apiPorts.stripeConnect?.() ?? null;
  const readDashboardKind = async (accountId: string): Promise<StripeDashboardKind | null> => {
    if (!stripeClient) return null;
    return getDashboardKind(stripeClient, accountId).catch((error: unknown) => {
      logProviderError("Stripe account read failed", error);
      return null;
    });
  };
  // Read at once: the store's own account (its finances and dashboard, when the member
  // may see it whole), the offer of its own Stripe account, and the accounts it left that
  // still matter, for a member who manages the settings.
  const canManage = hasPermission(store.role, "manage_settings");
  const [account, migrationOffer, legacyAccounts, processors] = await Promise.all([
    readStoreStripeAccountView(
      {
        accountId: store.stripeAccountId,
        chargesEnabled: store.stripeChargesEnabled ?? false,
        connectConfigured: stripeConfigured,
      },
      {
        readAccess: (accountId) => getStripeAccountAccess(store.id, accountId),
        readFinances,
        readDashboardKind,
      },
    ),
    getStripeAccountMigrationOffer(store),
    stripeConfigured && canManage ? getVisibleLegacyStripeAccounts(store.id) : [],
    // A demo store connects nothing.
    canManage && !store.demoVertical
      ? serverApi().then((api) => api.paymentProcessors.list({}))
      : null,
  ]);

  return (
    <SettingsPageShell title={t("payments.title")} description={t("payments.description")}>
      <PaymentsContent
        stripeAccountId={store.stripeAccountId}
        stripeChargesEnabled={store.stripeChargesEnabled ?? false}
        stripeOnboardingComplete={store.stripeOnboardingComplete ?? false}
        reservationMode={reservationMode}
        stripeConfigured={stripeConfigured}
        stripeInCountry={
          !store.settings?.country ||
          PROCESSOR_MANIFESTS.stripe.countries.has(store.settings.country)
        }
        defaultCurrency={store.settings?.currency ?? "EUR"}
        account={account}
        migrationOffer={migrationOffer}
        legacyAccounts={legacyAccounts}
        paymentInstructions={store.settings?.paymentInstructions ?? null}
        onlinePayments={canTakeOnlinePayments(store)}
        processors={processors}
        storeUrl={getStorefrontUrl(store.slug)}
        billed={isBillingEnabled()}
        canRequest={!isSelfHosted()}
      />
    </SettingsPageShell>
  );
}
