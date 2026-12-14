"use client";

import type { Ref } from "react";

import { useTranslations } from "next-intl";

import { Button, DialogFooter } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { ArrowLeftIcon, OpenInNewIcon } from "@louez/ui/icons";

import { ConnectAgentAddress } from "./connect-agent-address";
import type { Assistant } from "./util.assistants";

interface ConnectAgentAssistantProps {
  assistant: Assistant;
  mcpUrl: string;
  onBack: () => void;
  /**
   * `inline`: the way back above, the main action in the body (the settings
   * page). `outside`: both live in the dialog's footer
   * (`ConnectAgentAssistantFooter`).
   */
  actions?: "inline" | "outside";
  /** The assistant's name takes the focus when this step opens. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** `h4` under the page's own `h3`; `h3` in the dialog, under its title. */
  headingAs?: "h3" | "h4";
}

// Every assistant's steps hold three lines.
const STEPS = ["step1", "step2", "step3"] as const;

/**
 * The second step, for the assistant the user chose: add Louez in a click
 * where the assistant allows it, the address to paste otherwise, then the few
 * steps that follow and who may do them, in plain words.
 */
export const ConnectAgentAssistant = ({
  assistant: { key, name, Icon, addLink, startUrl },
  mcpUrl,
  onBack,
  actions = "inline",
  headingRef,
  headingAs: Heading = "h3",
}: ConnectAgentAssistantProps) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <div className="space-y-xl" data-assistant={key}>
      {actions === "inline" && (
        // Pulled back by its own padding, so the arrow lines up with the text below.
        <Button variant="ghost" size="sm" onClick={onBack} className="text-muted-foreground -ms-xl">
          <ArrowLeftIcon aria-hidden="true" />
          {t("changeAssistant")}
        </Button>
      )}
      <div className="flex items-center gap-l">
        {/* The same square key as the row the user picked. */}
        <IconTile size="sm" variant="key" className="corner-s">
          <Icon aria-hidden="true" className="size-4" />
        </IconTile>
        <Heading ref={headingRef} tabIndex={-1} className="text-body-m font-medium outline-none">
          {name}
        </Heading>
      </div>
      {addLink ? (
        actions === "inline" && <AddToAssistant name={name} href={addLink(mcpUrl)} />
      ) : (
        <ConnectAgentAddress mcpUrl={mcpUrl} />
      )}
      <ol className="text-muted-foreground list-decimal space-y-xs ps-xxl text-body-m marker:text-body-s">
        {STEPS.map((step) => (
          <li key={step}>
            {t.rich(`assistants.${key}.${step}`, {
              link: (chunks) => (
                <a
                  href={startUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground font-medium underline underline-offset-4"
                >
                  {chunks}
                </a>
              ),
            })}
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground text-body-s">{t(`assistants.${key}.note`)}</p>
      <p className="text-muted-foreground text-body-m">{t("whatHappens")}</p>
    </div>
  );
};

/** Opens the assistant with Louez filled in, in a new tab. */
const AddToAssistant = ({ name, href }: { name: string; href: string }) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <Button render={<a href={href} target="_blank" rel="noopener noreferrer" />}>
      {t("addTo", { name })}
      <OpenInNewIcon aria-hidden="true" />
    </Button>
  );
};

/**
 * The second step's actions in the dialog's footer: the way back to the
 * choice at the start, and, for an assistant that takes Louez from a link,
 * the button that opens it at the end. The others have no single action (the
 * address to paste and the steps are the action): the way back stands alone.
 */
export const ConnectAgentAssistantFooter = ({
  assistant: { name, addLink },
  mcpUrl,
  onBack,
}: Pick<ConnectAgentAssistantProps, "assistant" | "mcpUrl" | "onBack">) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <DialogFooter>
      {/* Alone, it still keeps to the start. */}
      <Button data-dismiss type="button" variant="ghost" onClick={onBack} className="sm:me-auto">
        {t("changeAssistant")}
      </Button>
      {addLink && <AddToAssistant name={name} href={addLink(mcpUrl)} />}
    </DialogFooter>
  );
};
