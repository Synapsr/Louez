"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";
import { GLASS_FRAME_ON_DARK } from "@/components/shared/glass";

import { AgentLogos } from "./agent-logos";
import { ConnectAgentDialog } from "./connect-agent-dialog";

interface ConnectAgentBannerProps {
  mcpUrl: string;
  oauthAvailable: boolean;
}

/**
 * The MCP page's way in, at its top: the four assistants' marks and one
 * sentence on the AI's Nuit sky, under a pane of frosted glass that fills it
 * (GLASS_FRAME_ON_DARK, as the setup list's offer), and a white button that opens the connect
 * dialog (the choice of assistant, then its steps). The choice no longer takes
 * the page: the page is the assistants already connected.
 */
export const ConnectAgentBanner = ({ mcpUrl, oauthAvailable }: ConnectAgentBannerProps) => {
  const t = useTranslations("agentConnections.assistantCard");
  const [open, setOpen] = useState(false);
  return (
    <Ciel animated name="nuit" className="@container/connect corner-xl text-white">
      <div
        className={cn(
          GLASS_FRAME_ON_DARK,
          "flex flex-col gap-l corner-xl p-xl *:relative @lg/connect:flex-row @lg/connect:items-center @lg/connect:justify-between",
        )}
      >
        <div className="min-w-0 space-y-m">
          <AgentLogos className="[&>li]:ring-0" />
          <p className="text-body-l font-heavy text-balance">{t("title")}</p>
        </div>
        <Button
          className="shrink-0 bg-white! text-black! shadow-none! hover:bg-white/90! @max-lg/connect:w-full"
          onClick={() => setOpen(true)}
        >
          {t("action")}
        </Button>
      </div>
      <ConnectAgentDialog
        open={open}
        onOpenChange={setOpen}
        mcpUrl={mcpUrl}
        oauthAvailable={oauthAvailable}
      />
    </Ciel>
  );
};
