"use client";

import { type RefObject, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import { ConnectAgentAddress } from "./connect-agent-address";
import { ConnectAgentAssistant } from "./connect-agent-assistant";
import { ConnectAgentDevelopers } from "./connect-agent-developers";
import { ConnectAgentPicker } from "./connect-agent-picker";
import type { Assistant } from "./util.assistants";

interface ConnectAgentGuideProps {
  /** `<app>/api/mcp`. */
  mcpUrl: string;
  /** False on an instance without HTTPS: no OAuth, API keys only. */
  oauthAvailable: boolean;
  /** `page`: the MCP settings page, with its own heading. `dialog`: the dialog carries it. */
  variant?: "page" | "dialog";
  /**
   * The steps' state, when the parent shows part of them itself: the dialog
   * puts the chosen assistant in its hero key and the way back at the hero's
   * top start. Without it, the guide keeps its own.
   */
  steps?: ConnectAgentSteps;
}

export interface ConnectAgentSteps {
  chosen: Assistant | null;
  choose: (assistant: Assistant) => void;
  back: () => void;
  sectionRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

/**
 * Which step the guide is on. Each step change moves the focus with it, so
 * keyboard and screen reader users land on the new step: its heading, or the
 * tile they came from.
 */
export const useConnectAgentSteps = (): ConnectAgentSteps => {
  const [chosen, setChosen] = useState<Assistant | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const choose = (assistant: Assistant) => {
    flushSync(() => setChosen(assistant));
    headingRef.current?.focus();
  };
  const back = () => {
    const from = chosen?.key;
    flushSync(() => setChosen(null));
    sectionRef.current?.querySelector<HTMLElement>(`button[data-assistant="${from}"]`)?.focus();
  };
  return { chosen, choose, back, sectionRef, headingRef };
};

/**
 * How to connect an AI assistant, for anyone, in two steps: pick the assistant
 * you use, then follow its steps alone. Developers get a folded panel under
 * the first step: the MCP address, API keys, Claude Code and code editors.
 */
export const ConnectAgentGuide = ({
  mcpUrl,
  oauthAvailable,
  variant = "page",
  steps,
}: ConnectAgentGuideProps) => {
  const t = useTranslations("agentConnections.guide");
  const ownSteps = useConnectAgentSteps();
  const { chosen, choose, back, sectionRef, headingRef } = steps ?? ownSteps;

  return (
    <section ref={sectionRef} className="space-y-xl">
      {variant === "page" && (
        <div className="space-y-xs">
          <h3 className="text-body-m font-medium">{t("title")}</h3>
          <p className="text-muted-foreground text-body-m">{t("description")}</p>
        </div>
      )}

      {!oauthAvailable ? (
        <>
          <Alert variant="warning">
            <WarningIcon className="mt-xxs size-4 shrink-0" aria-hidden="true" />
            <AlertDescription>{t("oauthUnavailable")}</AlertDescription>
          </Alert>
          <ConnectAgentAddress mcpUrl={mcpUrl} />
          <ConnectAgentDevelopers mcpUrl={mcpUrl} oauthAvailable={false} defaultOpen />
        </>
      ) : chosen ? (
        <ConnectAgentAssistant
          assistant={chosen}
          mcpUrl={mcpUrl}
          onBack={back}
          backButton={steps ? "dialog" : "inline"}
          headingRef={headingRef}
          headingAs={variant === "page" ? "h4" : "h3"}
        />
      ) : (
        <>
          <ConnectAgentPicker onChoose={choose} />
          <ConnectAgentDevelopers mcpUrl={mcpUrl} oauthAvailable />
        </>
      )}
    </section>
  );
};
