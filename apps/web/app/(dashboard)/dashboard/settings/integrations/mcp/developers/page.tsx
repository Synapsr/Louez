import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { Separator } from "@louez/ui";

import { ConnectAgentDevelopersHelp } from "@/components/agent-connections/connect-agent-developers-help";
import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { getMcpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import { getCurrentStore } from "@/lib/store-context";

import { ApiKeysPageContent } from "../api-keys-page-content";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * The MCP page's technical side, on a page of its own: how the server signs
 * in, Claude Code and code editors, then the API keys and the servers'
 * addresses. The MCP page keeps the assistants.
 */
export default async function McpDevelopersPage() {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const t = await getTranslations("agentConnections.guide");
  const tHub = await getTranslations("dashboard.settings.integrationsHub");

  return (
    <SettingsPageShell
      back={{ href: "/dashboard/settings/integrations/mcp", label: tHub("builtIn.mcp.name") }}
      title={t("developers.toggle")}
      description={t("developers.cardDescription")}
    >
      <div className="space-y-[calc(var(--space-xxl)*4/3)]">
        <ConnectAgentDevelopersHelp {...getMcpEndpoint()} keysLink={false} />
        <Separator />
        <ApiKeysPageContent />
      </div>
    </SettingsPageShell>
  );
}
