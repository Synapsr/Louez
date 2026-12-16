"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { ConnectAgentDialog } from "./connect-agent-dialog";

interface AgentAssistantOptionProps {
  mcpUrl: string;
  oauthAvailable: boolean;
  className?: string;
}

/**
 * The AI assistant offer inside the setup checklist, on its own sky
 * (sidebar-setup-checklist.tsx): the strip's sentence (agent-assistant-card.tsx)
 * in white, without its "?" nor a close of its own, and a white button. The
 * panel is narrow: the sentence takes the whole width, its button the line
 * under it.
 */
export const AgentAssistantOption = ({
  mcpUrl,
  oauthAvailable,
  className,
}: AgentAssistantOptionProps) => {
  const t = useTranslations("agentConnections.assistantCard");
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-l gap-y-m", className)}>
      <p className="min-w-0 flex-1 basis-full text-body-m font-medium text-white">{t("title")}</p>
      <Button
        variant="outline"
        size="sm"
        className="w-full bg-white! text-black! shadow-none! hover:bg-white/90!"
        onClick={() => setGuideOpen(true)}
      >
        {t("action")}
      </Button>
      <ConnectAgentDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        mcpUrl={mcpUrl}
        oauthAvailable={oauthAvailable}
      />
    </div>
  );
};
