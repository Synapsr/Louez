"use client";

import Link from "next/link";

import { useLocale, useTranslations } from "next-intl";

import { IconTile } from "@louez/ui/components/icon-tile";
import { CodeIcon, OpenInNewIcon } from "@louez/ui/icons";

import { assistantsHelpUrl } from "./util.assistant-links";

interface ConnectAgentDevelopersProps {
  /** False on an instance without HTTPS: API keys are the only way in, said in full. */
  oauthAvailable: boolean;
}

/**
 * The technical side of connecting, as one quiet card: the whole card opens
 * the documentation on louez.io (the MCP server, Claude Code, code editors,
 * API keys). Without OAuth, the card first says why a key is needed and links
 * to the API keys page.
 */
export const ConnectAgentDevelopers = ({ oauthAvailable }: ConnectAgentDevelopersProps) => {
  const t = useTranslations("agentConnections.guide");
  const locale = useLocale();
  return (
    <div className="space-y-m">
      {!oauthAvailable && (
        <p className="text-muted-foreground text-body-m">
          {t("developers.serverWithoutOAuth")} {t("developers.apiKeyDescription")}{" "}
          <Link
            href="/dashboard/settings/integrations/mcp#api-keys"
            className="text-foreground font-medium underline underline-offset-4"
          >
            {t("developers.apiKeyLink")}
          </Link>
        </p>
      )}
      <a
        href={assistantsHelpUrl(locale)}
        target="_blank"
        rel="noopener noreferrer"
        // The assistants' tile, a row wide: same edge, same hover. The trailing icon's
        // glyph is airy: a wider end inset, so it sits optically as far in as the key.
        className="group/dev bg-card shadow-hairline hover:shadow-hairline-hover focus-visible:ring-ring focus-visible:ring-offset-card flex items-center gap-l corner-s p-m pe-l outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-offset-2 active:bg-muted"
      >
        <IconTile size="sm" variant="key" className="corner-s">
          <CodeIcon aria-hidden="true" className="size-4" />
        </IconTile>
        <span className="min-w-0 flex-1">
          <span className="block text-body-m font-medium">{t("developers.toggle")}</span>
          <span className="text-muted-foreground block truncate text-body-s">
            {t("developers.cardDescription")}
          </span>
        </span>
        <OpenInNewIcon
          aria-hidden="true"
          className="text-muted-foreground group-hover/dev:text-foreground size-4 shrink-0"
        />
      </a>
    </div>
  );
};
