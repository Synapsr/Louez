"use client";

import { useId } from "react";

import Link from "next/link";

import { useLocale, useTranslations } from "next-intl";

import { Button, Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";
import { CopyField } from "@louez/ui/components/copy-field";
import { IconTile } from "@louez/ui/components/icon-tile";
import { ChevronDownIcon, CodeIcon, OpenInNewIcon } from "@louez/ui/icons";

import {
  assistantsHelpUrl,
  claudeCodeCommand,
  cursorInstallLink,
  vscodeInstallLink,
} from "./util.assistant-links";

interface ConnectAgentDevelopersProps {
  /** This instance's MCP address: the commands and install links point at it. */
  mcpUrl: string;
  /** False on an instance without HTTPS: API keys are the only way in. */
  oauthAvailable: boolean;
  /** Opens the panel at first: on an instance without OAuth, it is the only way in. */
  defaultOpen?: boolean;
}

/**
 * The technical side of connecting, folded away (as in prod): what the address
 * is and how it signs in, API keys for scripts, Claude Code's command and
 * one-click installs for Cursor and VS Code, all built from this instance's
 * own address, then louez.io's documentation for more.
 */
export const ConnectAgentDevelopers = ({
  mcpUrl,
  oauthAvailable,
  defaultOpen = false,
}: ConnectAgentDevelopersProps) => {
  const t = useTranslations("agentConnections.guide");
  const locale = useLocale();
  const commandId = useId();
  const command = claudeCodeCommand(mcpUrl);
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      className="bg-card shadow-hairline corner-s"
      data-agent-developers
    >
      <CollapsibleTrigger className="group/dev focus-visible:ring-ring flex w-full items-center gap-l corner-s p-m pe-l text-start outline-none focus-visible:ring-2">
        <IconTile size="sm" variant="key" className="corner-s">
          <CodeIcon aria-hidden="true" className="size-4" />
        </IconTile>
        <span className="min-w-0 flex-1">
          <span className="block text-body-m font-medium">{t("developers.toggle")}</span>
          <span className="text-muted-foreground block truncate text-body-s">
            {t("developers.cardDescription")}
          </span>
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0 transition-transform duration-200 group-data-panel-open/dev:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsiblePanel className="motion-reduce:transition-none">
        <div className="text-muted-foreground space-y-xl border-t p-m text-body-m">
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
              <div className="space-y-s">
                <p id={commandId} className="text-foreground font-medium">
                  Claude Code
                </p>
                <CopyField
                  value={command}
                  aria-labelledby={commandId}
                  copyLabel={t("copy")}
                  copiedLabel={t("copied")}
                />
              </div>
              <div className="space-y-s">
                <p className="text-foreground font-medium">{t("developers.editorsTitle")}</p>
                <div className="flex flex-wrap gap-s">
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
          <a
            href={assistantsHelpUrl(locale)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground inline-flex items-center gap-xs font-medium underline underline-offset-4"
          >
            {t("developers.docsLink")}
            <OpenInNewIcon aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
};
