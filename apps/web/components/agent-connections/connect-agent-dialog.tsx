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
import { BotIcon } from "@louez/ui/icons";

import { ConnectAgentGuide } from "./connect-agent-guide";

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
 * "Later" button would only repeat it.
 */
export const ConnectAgentDialog = ({
  open,
  onOpenChange,
  mcpUrl,
  oauthAvailable,
}: ConnectAgentDialogProps) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader sky="prune" layout="hero" heroKey={<BotIcon />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <ConnectAgentGuide mcpUrl={mcpUrl} oauthAvailable={oauthAvailable} variant="dialog" />
        </DialogPanel>
      </DialogContent>
    </Dialog>
  );
};
