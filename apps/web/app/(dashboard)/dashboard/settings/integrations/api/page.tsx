import Link from "next/link";
import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";

import { MCP_DEVELOPERS_HREF } from "@/components/agent-connections/util.assistant-links";
import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getCurrentStore } from "@/lib/store-context";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/** The public REST API reference (packages/api platform/openapi.ts), a route handler, not a page. */
const API_REFERENCE_PATH = "/api/v1/docs";

export default async function ApiIntegrationPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const t = await getTranslations("dashboard.settings.integrationsHub");
  const tEmbed = await getTranslations("dashboard.settings.embed");

  return (
    <SettingsPageShell
      back={{ href: "/dashboard/settings/integrations", label: tEmbed("backToIntegrations") }}
      title={t("builtIn.api.name")}
      description={t("builtIn.api.description")}
    >
      <SettingsSection>
        <SettingsRow
          layout="stack"
          label={t("builtIn.api.betaTitle")}
          description={t("builtIn.api.betaDescription")}
        >
          <div className="flex flex-col gap-m sm:flex-row sm:flex-wrap">
            <Button render={<a href={API_REFERENCE_PATH} target="_blank" rel="noopener" />}>
              {t("builtIn.api.openReference")}
            </Button>
            <Button
              variant="outline"
              render={<Link href={`${MCP_DEVELOPERS_HREF}#api-keys`} />}
            >
              {t("builtIn.api.createKey")}
            </Button>
          </div>
        </SettingsRow>
      </SettingsSection>
    </SettingsPageShell>
  );
}
