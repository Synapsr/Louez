"use client";

import { useTranslations } from "next-intl";

import type { LateFeeRule } from "@louez/types";
import { PopoverDescription } from "@louez/ui";

import { HelpPopover } from "@/components/dashboard/help-popover";
import { useLateFeeWords } from "@/hooks/use-late-fee-words";

interface LateFeeHelpProps {
  rule: LateFeeRule;
  currency: string;
  /** The due date is seven days old or more: the fee is only proposed. */
  suggestedOnly?: boolean;
}

/** The "?" beside "Late fees": the rule the reservation keeps, and what Louez never does alone. */
export const LateFeeHelp = ({ rule, currency, suggestedOnly = false }: LateFeeHelpProps) => {
  const t = useTranslations("dashboard.reservations.lateFee");
  const tTerms = useTranslations("common.lateFee");
  const { terms } = useLateFeeWords(currency);
  return (
    <HelpPopover label={tTerms("helpLabel")}>
      <PopoverDescription>{terms(rule).join(" ")}</PopoverDescription>
      {suggestedOnly ? <PopoverDescription>{t("suggestedHelp")}</PopoverDescription> : null}
      <PopoverDescription>{t("ruleHelp")}</PopoverDescription>
    </HelpPopover>
  );
};
