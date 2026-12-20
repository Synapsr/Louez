"use client";

import { useState } from "react";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertTitle, Button } from "@louez/ui";

import { AgentAssistantInfo } from "./agent-assistant-info";
import { AgentLogos } from "./agent-logos";
import { ConnectAgentDialog } from "./connect-agent-dialog";

interface AgentAssistantCardProps {
  mcpUrl: string;
  oauthAvailable: boolean;
  /** Shows a close button; the caller decides what closing means. */
  onDismiss?: () => void;
  /** The close is being saved: the button waits. */
  dismissing?: boolean;
  className?: string;
}

/**
 * A one-line strip offering to let Claude, ChatGPT and the others set up the
 * store: their marks, one sentence with a "?" that says more, and a button
 * that opens the connect guide in a dialog.
 */
export const AgentAssistantCard = ({
  mcpUrl,
  oauthAvailable,
  onDismiss,
  dismissing = false,
  className,
}: AgentAssistantCardProps) => {
  const t = useTranslations("agentConnections.assistantCard");
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <>
      {/* An offer that is part of the page, not news: no role. */}
      <Alert variant="neutral" role={null} className={className}>
        <AlertTitle className="flex flex-wrap items-center gap-x-l gap-y-m">
          <AgentLogos />
          <p className="min-w-0 flex-1 basis-40">
            {t("title")} <AgentAssistantInfo />
          </p>
        </AlertTitle>
        <AlertAction className="items-center">
          <Button variant="outline" size="sm" onClick={() => setGuideOpen(true)}>
            {t("action")}
          </Button>
          {onDismiss && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onDismiss}
              disabled={dismissing}
              aria-label={t("dismiss")}
              title={t("dismiss")}
              className="text-muted-foreground"
            >
              <X />
            </Button>
          )}
        </AlertAction>
      </Alert>
      <ConnectAgentDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        mcpUrl={mcpUrl}
        oauthAvailable={oauthAvailable}
      />
    </>
  );
};
