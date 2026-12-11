"use client";

import Link from "next/link";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";

import { CopyButton } from "@/components/ui/copy-button";

import { claudeCodeCommand, cursorInstallLink, vscodeInstallLink } from "./util.assistant-links";

interface ConnectAgentDevelopersProps {
  mcpUrl: string;
  oauthAvailable: boolean;
  /** Opens the panel at first: on an instance without OAuth, it is the only way in. */
  defaultOpen?: boolean;
  /** A hairline above, on the settings page. The dialog leaves it out: the link sits quietly under the choices. */
  divider?: boolean;
}

/**
 * The technical side of connecting, folded away: what the address is, how it
 * signs in, API keys for scripts, and one-click installs for code tools.
 */
export const ConnectAgentDevelopers = ({
  mcpUrl,
  oauthAvailable,
  defaultOpen = false,
  divider = true,
}: ConnectAgentDevelopersProps) => {
  const t = useTranslations("agentConnections.guide");
  const command = claudeCodeCommand(mcpUrl);
  return (
    <Collapsible defaultOpen={defaultOpen} className={divider ? "edge-t-s pt-l" : undefined}>
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-s corner-s text-body-m font-medium outline-none focus-visible:ring-2">
        {t("developers.toggle")}
        <ChevronDown
          aria-hidden="true"
          className="size-4 -rotate-90 transition-transform duration-200 group-data-panel-open:rotate-0 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsiblePanel className="motion-reduce:transition-none">
        <div className="text-muted-foreground space-y-xl pt-l text-body-m">
          <p>{t(oauthAvailable ? "developers.server" : "developers.serverWithoutOAuth")}</p>
          <div className="space-y-xs">
            <p className="text-foreground font-medium">{t("developers.apiKeyTitle")}</p>
            <p>{t("developers.apiKeyDescription")}</p>
            <Link
              href="/dashboard/settings/integrations/mcp#api-keys"
              className="text-foreground font-medium underline underline-offset-4"
            >
              {t("developers.apiKeyLink")}
            </Link>
          </div>
          {/* Code tools sign in through OAuth too: without it, only API keys work. */}
          {oauthAvailable && (
            <>
              <div className="space-y-xs">
                <p className="text-foreground font-medium">Claude Code</p>
                <div className="bg-muted flex items-center gap-m corner-m edge-s p-xs ps-l">
                  <code className="min-w-0 flex-1 truncate font-data text-body-s">{command}</code>
                  <CopyButton
                    value={command}
                    label={t("copy")}
                    copiedLabel={t("copied")}
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                  />
                </div>
              </div>
              <div className="space-y-m">
                <p className="text-foreground font-medium">{t("developers.editorsTitle")}</p>
                <div className="flex flex-wrap gap-m">
                  <Button
                    variant="outline"
                    size="sm"
                    render={<a href={cursorInstallLink(mcpUrl)} />}
                  >
                    {t("addTo", { name: "Cursor" })}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    render={<a href={vscodeInstallLink(mcpUrl)} />}
                  >
                    {t("addTo", { name: "VS Code" })}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
};
