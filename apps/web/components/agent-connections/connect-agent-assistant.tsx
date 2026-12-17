"use client";

import type { Ref } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { ArrowLeftIcon, OpenInNewIcon } from "@louez/ui/icons";

import { InfoCallout } from "@/components/dashboard/info-callout";

import { ConnectAgentAddress } from "./connect-agent-address";
import { type Assistant, assistantPluginUrl } from "./util.assistants";

interface ConnectAgentAssistantProps {
  assistant: Assistant;
  mcpUrl: string;
  onBack: () => void;
  /**
   * Where the way back lives: above the step (`inline`, the settings page), or
   * in the dialog's hero, at its top start (`dialog`). The main action stays in
   * the body either way.
   */
  backButton?: "inline" | "dialog";
  /** The assistant's name takes the focus when this step opens. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** `h4` under the page's own `h3`; `h3` in the dialog, under its title. */
  headingAs?: "h3" | "h4";
}

// Every assistant's steps hold three lines; with its plugin, they are the plugin's.
const STEPS = ["step1", "step2", "step3"] as const;
const PLUGIN_STEPS = ["pluginStep1", "pluginStep2", "pluginStep3"] as const;

/**
 * The second step, for the assistant the user chose: its name with the button
 * that adds Louez facing it (its plugin, or a form filled in), the address to
 * paste where there is no button, then the few steps that follow and who may
 * do them, in plain words. With a plugin, the manual way follows.
 */
export const ConnectAgentAssistant = ({
  assistant,
  mcpUrl,
  onBack,
  backButton = "inline",
  headingRef,
  headingAs: Heading = "h3",
}: ConnectAgentAssistantProps) => {
  const { key, name, Icon, addLink, hasNote = true } = assistant;
  const t = useTranslations("agentConnections.guide");
  const pluginUrl = assistantPluginUrl(assistant, mcpUrl);
  const addHref = pluginUrl ?? addLink?.(mcpUrl);
  return (
    <div className="space-y-xl" data-assistant={key}>
      {backButton === "inline" && (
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
        <Heading
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 flex-1 text-body-m font-medium outline-none"
        >
          {name}
        </Heading>
        {addHref && <AddToAssistant name={name} href={addHref} />}
      </div>
      {!addHref && <ConnectAgentAddress mcpUrl={mcpUrl} />}
      <AssistantSteps
        assistant={assistant}
        steps={pluginUrl ? PLUGIN_STEPS : STEPS}
      />
      {/* Who may do it, or what it can't do: information, in its callout. */}
      {hasNote && (
        <InfoCallout>
          {t(pluginUrl ? `assistants.${key}.pluginNote` : `assistants.${key}.note`)}
        </InfoCallout>
      )}
      {/* With a plugin, the way without it stays at hand (as in prod): the form
          filled in, or the address to paste, then its own steps. */}
      {pluginUrl && (
        <div className="space-y-l border-t pt-xl" data-assistant-manual>
          <p className="text-body-m font-medium">{t("manualTitle")}</p>
          {addLink ? (
            <Button
              variant="outline"
              render={<a href={addLink(mcpUrl)} target="_blank" rel="noopener noreferrer" />}
            >
              {t("addTo", { name })}
              <OpenInNewIcon aria-hidden="true" />
            </Button>
          ) : (
            <ConnectAgentAddress mcpUrl={mcpUrl} />
          )}
          <AssistantSteps assistant={assistant} steps={STEPS} />
          {hasNote && <InfoCallout>{t(`assistants.${key}.note`)}</InfoCallout>}
        </div>
      )}
    </div>
  );
};

/**
 * An assistant's numbered steps. The numbers stand in one column with the
 * note's icon below, and the steps' text lines up with the note's: the list is
 * inset like the note, its 1px edge included.
 */
const AssistantSteps = ({
  assistant: { key, startUrl },
  steps,
}: {
  assistant: Assistant;
  steps: readonly (typeof STEPS)[number][] | readonly (typeof PLUGIN_STEPS)[number][];
}) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <ol className="text-muted-foreground space-y-xs ps-[calc(var(--space-xl)+1px)] text-body-m">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-m">
          <span aria-hidden="true" className="w-4 shrink-0 text-center tabular-nums">
            {index + 1}
          </span>
          <span className="min-w-0">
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
          </span>
        </li>
      ))}
    </ol>
  );
};

/** Opens the assistant on Louez's plugin, or with Louez filled in, in a new tab. */
const AddToAssistant = ({ name, href }: { name: string; href: string }) => {
  const t = useTranslations("agentConnections.guide");
  return (
    <Button render={<a href={href} target="_blank" rel="noopener noreferrer" />}>
      {t("addTo", { name })}
      <OpenInNewIcon aria-hidden="true" />
    </Button>
  );
};
