import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { AgentConnectionsSection } from "@/components/agent-connections/agent-connections-section";
import { ConnectAgentBanner } from "@/components/agent-connections/connect-agent-banner";
import { ConnectAgentDevelopersLink } from "@/components/agent-connections/connect-agent-developers-link";
import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { getMcpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import { getCurrentStore } from "@/lib/store-context";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function McpIntegrationPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const t = await getTranslations("dashboard.settings.api");
  const tHub = await getTranslations("dashboard.settings.integrationsHub");
  const tGuide = await getTranslations("agentConnections.guide");
  const endpoint = getMcpEndpoint();

  return (
    <SettingsPageShell
      back={{ href: "/dashboard/settings/integrations", label: t("backToIntegrations") }}
      title={tHub("builtIn.mcp.name")}
      description={tGuide("description")}
    >
      {/* The assistants first: the way to connect one, then those connected.
          The technical side (API keys, servers, code tools) on its own page. */}
      <div className="space-y-[calc(var(--space-xxl)*4/3)]">
        <ConnectAgentBanner {...endpoint} />
        <AgentConnectionsSection />
        <ConnectAgentDevelopersLink />
      </div>
    </SettingsPageShell>
  );
}
