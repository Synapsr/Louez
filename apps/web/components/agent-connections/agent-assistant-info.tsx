"use client";

import { useTranslations } from "next-intl";

import { PopoverDescription } from "@louez/ui";

import { HelpPopover } from "@/components/dashboard/help-popover";

/** The "?" of the assistant strip: what an assistant can do, in a popover. */
export const AgentAssistantInfo = () => {
  const t = useTranslations("agentConnections.assistantCard");
  return (
    <HelpPopover label={t("infoLabel")}>
      <PopoverDescription>{t("info")}</PopoverDescription>
    </HelpPopover>
  );
};
