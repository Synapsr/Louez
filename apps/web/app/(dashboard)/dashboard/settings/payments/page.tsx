import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { log } from "@/lib/evlog";
import {
  getStripeAccountMigrationOffer,
  getVisibleLegacyStripeAccounts,
} from "@/lib/stripe/account-migration";
import { isConnectConfigured } from "@/lib/stripe/client";
import {
  getConnectedAccountFinances,
  type ConnectedAccountFinances,
} from "@/lib/stripe/connected-account-finances";
import { getCurrentStore, hasPermission } from "@/lib/store-context";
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
  // Read at once: the store's own finances, the offer of its own Stripe account, and the
  // accounts it left that still matter, for a member who manages the settings.
  const [finances, migrationOffer, legacyAccounts] = await Promise.all([
    stripeConfigured && store.stripeAccountId && store.stripeChargesEnabled
      ? readFinances(store.stripeAccountId)
      : null,
    getStripeAccountMigrationOffer(store),
    stripeConfigured && hasPermission(store.role, "manage_settings")
      ? getVisibleLegacyStripeAccounts(store.id)
      : [],
  ]);

  return (
    <SettingsPageShell title={t("payments.title")} description={t("payments.description")}>
      <PaymentsContent
        stripeAccountId={store.stripeAccountId}
        stripeChargesEnabled={store.stripeChargesEnabled ?? false}
        stripeOnboardingComplete={store.stripeOnboardingComplete ?? false}
        reservationMode={reservationMode}
        stripeConfigured={stripeConfigured}
        defaultCurrency={store.settings?.currency ?? "EUR"}
        finances={finances}
        migrationOffer={migrationOffer}
        legacyAccounts={legacyAccounts}
      />
    </SettingsPageShell>
  );
}
