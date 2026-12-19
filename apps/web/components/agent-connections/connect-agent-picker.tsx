"use client";

import { useId } from "react";

import { ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { IconTile } from "@louez/ui/components/icon-tile";

import { ASSISTANTS, type Assistant } from "./util.assistants";

interface ConnectAgentPickerProps {
  onChoose: (assistant: Assistant) => void;
}

/**
 * The first step: which assistant the user has, one row each, two by two.
 * A row is a rounded rectangle on a hairline: `corner-s`, the floor of the
 * concentric rule (the dialog's 16px corner less its 24px padding), and its
 * logo key the same, 8px in. Hovering darkens the hairline, nothing lifts;
 * the chevron says the row leads to the next step. On a phone the rows are
 * too narrow for it next to "Mistral Vibe": the whole row is the button.
 */
export const ConnectAgentPicker = ({ onChoose }: ConnectAgentPickerProps) => {
  const t = useTranslations("agentConnections.guide");
  const labelId = useId();
  return (
    <div className="space-y-m">
      <p id={labelId} className="text-body-m font-medium">
        {t("chooseAssistant")}
      </p>
      <ul aria-labelledby={labelId} className="grid grid-cols-2 gap-m">
        {ASSISTANTS.map((assistant) => (
          <li key={assistant.key}>
            <button
              type="button"
              data-assistant={assistant.key}
              onClick={() => onChoose(assistant)}
              className="group/assistant flex w-full cursor-pointer items-center gap-l corner-s bg-card p-m text-start text-body-m font-medium shadow-hairline transition-shadow outline-none hover:shadow-hairline-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:bg-muted"
            >
              <IconTile size="sm" variant="key" className="corner-s" data-slot="assistant-key">
                <assistant.Icon aria-hidden="true" className="size-4" />
              </IconTile>
              <span className="min-w-0 flex-1 truncate">{assistant.name}</span>
              <ChevronRightIcon
                aria-hidden="true"
                className="text-muted-foreground/60 group-hover/assistant:text-muted-foreground size-4 shrink-0 transition-transform group-hover/assistant:translate-x-0.5 motion-reduce:transition-none max-sm:hidden"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
