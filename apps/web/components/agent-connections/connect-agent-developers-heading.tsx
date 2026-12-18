"use client";

import { useTranslations } from "next-intl";

import { IconTile } from "@louez/ui/components/icon-tile";
import { CodeIcon } from "@louez/ui/icons";

/** The developers' tile: a code key, the title and what it holds, on one line. */
export const ConnectAgentDevelopersHeading = () => {
  const t = useTranslations("agentConnections.guide");
  return (
    <>
      <IconTile size="sm" variant="key" className="corner-s">
        <CodeIcon aria-hidden="true" className="size-4" />
      </IconTile>
      <span className="min-w-0 flex-1">
        <span className="block text-body-m font-medium">{t("developers.toggle")}</span>
        <span className="text-muted-foreground block truncate text-body-s">
          {t("developers.cardDescription")}
        </span>
      </span>
    </>
  );
};
