import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { serverApi } from "@/lib/api/server-api";
import { isSelfHosted } from "@/lib/hosting";
import { getCurrentStore, hasPermission } from "@/lib/store-context";

import { PAYMENTS_HREF } from "../util.payment-processors";
import { DepositsCatalog } from "./deposits-catalog";
import { ProcessorsCatalog } from "./processors-catalog";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/** Every way a store can be paid beside Louez's own Stripe, as the integrations are listed. */
export default async function PaymentProcessorsPage({
  searchParams,
}: {
  searchParams: Promise<{ for?: string | string[] }>;
}) {
  const store = await getCurrentStore();
  if (!store) redirect("/onboarding");
  // A demo store connects nothing.
  if (!hasPermission(store.role, "manage_settings") || store.demoVertical) redirect(PAYMENTS_HREF);

  const t = await getTranslations("dashboard.settings.payments");
  const [view, asked] = await Promise.all([
    serverApi().then((api) => api.paymentProcessors.list({})),
    searchParams,
  ]);

  if (asked.for === "deposits") {
    return (
      <SettingsPageShell
        back={{ href: PAYMENTS_HREF, label: t("title") }}
        title={t("processors.deposits.listTitle")}
        description={t("processors.deposits.listDescription")}
      >
        <DepositsCatalog view={view} />
      </SettingsPageShell>
    );
  }

  return (
    <SettingsPageShell
      back={{ href: PAYMENTS_HREF, label: t("title") }}
      title={t("processors.listTitle")}
      description={t("processors.description")}
    >
      <ProcessorsCatalog
        view={view}
        instructions={store.settings?.paymentInstructions ?? null}
        canRequest={!isSelfHosted()}
      />
    </SettingsPageShell>
  );
}
