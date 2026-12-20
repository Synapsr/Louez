"use client";

import { useId } from "react";

import Link from "next/link";

import { useLocale, useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { CopyField } from "@louez/ui/components/copy-field";
import { OpenInNewIcon } from "@louez/ui/icons";

import {
  MCP_DEVELOPERS_HREF,
  assistantsHelpUrl,
  claudeCodeCommand,
  cursorInstallLink,
  vscodeInstallLink,
} from "./util.assistant-links";

interface ConnectAgentDevelopersHelpProps {
  /** This instance's MCP address: the commands and install links point at it. */
  mcpUrl: string;
  /** False on an instance without HTTPS: API keys are the only way in. */
  oauthAvailable: boolean;
  /** Links to the API keys; off on the developers' page, where they follow. */
  keysLink?: boolean;
}

/**
 * The technical side of connecting: what the address is and how it signs in,
 * API keys for scripts, Claude Code's command and one-click installs for
 * Cursor and VS Code, all built from this instance's own address, then
 * louez.io's documentation for more. `keysLink` points to the developers'
 * page, where the keys are; that page leaves it out, the keys follow below.
 */
export const ConnectAgentDevelopersHelp = ({
  mcpUrl,
  oauthAvailable,
  keysLink = true,
}: ConnectAgentDevelopersHelpProps) => {
  const t = useTranslations("agentConnections.guide");
  const locale = useLocale();
  const commandId = useId();
  const command = claudeCodeCommand(mcpUrl);
  return (
    <div className="text-muted-foreground space-y-xl text-body-m">
      <p>{t(oauthAvailable ? "developers.server" : "developers.serverWithoutOAuth")}</p>
      <div className="space-y-xs">
        <p className="text-foreground font-medium">{t("developers.apiKeyTitle")}</p>
        <p>{t("developers.apiKeyDescription")}</p>
        {keysLink && (
          <Link
            href={`${MCP_DEVELOPERS_HREF}#api-keys`}
            className="text-foreground font-medium underline underline-offset-4"
          >
            {t("developers.apiKeyLink")}
          </Link>
        )}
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
              <Button variant="outline" size="sm" render={<a href={cursorInstallLink(mcpUrl)} />}>
                {t("addTo", { name: "Cursor" })}
              </Button>
              <Button variant="outline" size="sm" render={<a href={vscodeInstallLink(mcpUrl)} />}>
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
  );
};
