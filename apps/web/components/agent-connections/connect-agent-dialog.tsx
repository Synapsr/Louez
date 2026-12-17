"use client";

import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogTitle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { ArrowLeftIcon } from "@louez/ui/icons";
import { AgentFillIcon } from "@louez/ui/icons/fill";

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
 * wears its logo (the same sky, only the glyph changes) and the way back sits
 * at the hero's top start, mirroring the cross: no footer, the step's action
 * (Claude's link) stays in the body.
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
        {/* Shown once, at the choice: the chosen assistant's step keeps to its
            own. Still read to screen readers there, so the dialog keeps its description. */}
        <DialogDescription className={chosen ? "sr-only" : undefined}>
          {t("description")}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <ConnectAgentGuide
          mcpUrl={mcpUrl}
          oauthAvailable={oauthAvailable}
          variant="dialog"
          steps={steps}
        />
      </DialogPanel>
      {chosen && <BackToChoice onBack={steps.back} />}
    </>
  );
};

/**
 * The way back to the choice, an arrow at the hero's top start: the cross's
 * twin (same size, same rest and hover on the sky), named by its tooltip.
 */
const BackToChoice = ({ onBack }: { onBack: () => void }) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t("changeAssistant")}
            onClick={onBack}
            className="absolute start-(--space-l) top-(--space-l) text-white/72 hover:bg-white hover:text-pierre-950 max-sm:size-11"
          />
        }
      >
        <ArrowLeftIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{t("changeAssistant")}</TooltipContent>
    </Tooltip>
  );
};
