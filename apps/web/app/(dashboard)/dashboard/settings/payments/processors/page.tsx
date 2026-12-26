import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { serverApi } from "@/lib/api/server-api";
import { isSelfHosted } from "@/lib/hosting";
import { getCurrentStore, hasPermission } from "@/lib/store-context";

import { PAYMENTS_HREF } from "../util.payment-processors";
import { ProcessorsCatalog } from "./processors-catalog";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/** Every way a store can be paid beside Louez's own Stripe, as the integrations are listed. */
export default async function PaymentProcessorsPage() {
  const store = await getCurrentStore();
  if (!store) redirect("/onboarding");
  // A demo store connects nothing.
  if (!hasPermission(store.role, "manage_settings") || store.demoVertical) redirect(PAYMENTS_HREF);

  const t = await getTranslations("dashboard.settings.payments");
  const view = await (await serverApi()).paymentProcessors.list({});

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
