"use client";

import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@louez/ui";
import { AgentFillIcon } from "@louez/ui/icons/fill";

import { ConnectAgentAssistantFooter } from "./connect-agent-assistant";
import { ConnectAgentGuide, useConnectAgentSteps } from "./connect-agent-guide";

interface ConnectAgentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mcpUrl: string;
  oauthAvailable: boolean;
}

/**
 * The connect guide of the MCP settings page, opened where the user is: a
 * Prune hero with the assistant's glass key, then the title, the text and
 * the guide, all aligned to the start. The cross is the way out: the first
 * step has no action of its own (picking an assistant is the action), so a
 * "Later" button would only repeat it. Once an assistant is chosen, the key
 * wears its logo (the same sky, only the glyph changes) and a footer holds
 * the way back at the start and the step's main action at the end.
 */
export const ConnectAgentDialog = ({
  open,
  onOpenChange,
  mcpUrl,
  oauthAvailable,
}: ConnectAgentDialogProps) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <ConnectAgentDialogSteps mcpUrl={mcpUrl} oauthAvailable={oauthAvailable} />
      </DialogContent>
    </Dialog>
  );
};

// Inside the popup, so each opening starts again from the choice.
const ConnectAgentDialogSteps = ({
  mcpUrl,
  oauthAvailable,
}: Pick<ConnectAgentDialogProps, "mcpUrl" | "oauthAvailable">) => {
  const t = useTranslations("agentConnections.guide");
  const steps = useConnectAgentSteps();
  const { chosen } = steps;
  return (
    <>
      <DialogHeader
        sky="prune"
        layout="hero"
        heroKey={
          chosen ? (
            // The logo in white, like every key's glyph: its own colours are
            // forced to the key's ink. Edge to edge in its box where the
            // robot keeps a margin, so a step smaller to weigh the same.
            <chosen.Icon
              aria-hidden="true"
              className="size-8! [&_path]:fill-current [@media(max-height:700px)]:size-6!"
            />
          ) : (
            <AgentFillIcon />
          )
        }
      >
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <ConnectAgentGuide
          mcpUrl={mcpUrl}
          oauthAvailable={oauthAvailable}
          variant="dialog"
          steps={steps}
        />
      </DialogPanel>
      {chosen && (
        <ConnectAgentAssistantFooter assistant={chosen} mcpUrl={mcpUrl} onBack={steps.back} />
      )}
    </>
  );
};
