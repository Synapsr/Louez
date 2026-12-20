import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { isSelfHosted } from "@/lib/hosting";
import { getCurrentStore } from "@/lib/store-context";

import { IntegrationsCatalogView } from "./components/integrations-catalog-view";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function IntegrationsPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const t = await getTranslations("dashboard.settings");

  return (
    <SettingsPageShell title={t("integrations")} description={t("integrationsPage.description")}>
      {/* Requests go to Louez's team: a self-hosted instance has no one there to read them. */}
      <IntegrationsCatalogView canRequest={!isSelfHosted()} />
    </SettingsPageShell>
  );
}
