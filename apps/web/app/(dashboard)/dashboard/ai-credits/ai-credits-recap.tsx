"use client";

import { useLocale, useTranslations } from "next-intl";

import { PopoverDescription } from "@louez/ui";

import { formatCredits } from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  aiCreditsSpendParts,
  type AiCreditsSpendByUse,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";
import { HelpPopover } from "@/components/dashboard/help-popover";

import { AiCreditsSpendBar, type AiCreditsSpendBarPart } from "./ai-credits-spend-bar";

interface AiCreditsRecapProps {
  /** Credits spent since the 1st, every use together. */
  credits: number;
  /** The same month's credits, per use. */
  spend: AiCreditsSpendByUse;
}

/**
 * This month in one look, at the head of the history, straight on the card
 * (spacing and the tabs' line set it apart): the credits spent and where
 * they went (conversations, calls with the number they ring, images).
 * A month without spend is one line.
 */
export const AiCreditsRecap = ({ credits, spend }: AiCreditsRecapProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const locale = useLocale();

  const labels: Record<AiCreditsSpendBarPart["use"], string> = {
    conversations: t("page.recapConversations"),
    voice: t("page.recapCalls"),
    photos: t("page.recapImages"),
  };
  const parts: AiCreditsSpendBarPart[] = aiCreditsSpendParts(spend).map((part) => ({
    ...part,
    label: labels[part.use],
  }));
  const quiet = credits <= 0 || parts.length === 0;

  return (
    <div className="space-y-l pt-m">
      <div className="flex flex-wrap items-center justify-between gap-x-xl gap-y-xs">
        <div className="flex min-w-0 items-center gap-s">
          <p className="text-body-m font-medium">{t("page.recapTitle")}</p>
          <HelpPopover label={t("page.recapTitle")}>
            <PopoverDescription>{t("page.recapDescription")}</PopoverDescription>
          </HelpPopover>
        </div>
        {!quiet && (
          <p className="text-muted-foreground flex items-baseline gap-m text-body-m">
            {t("page.recapCredits")}
            <span className="text-foreground text-body-xl leading-none font-heavy tabular-nums">
              {formatCredits(credits, locale)}
            </span>
          </p>
        )}
      </div>
      {quiet ? (
        <p className="text-muted-foreground text-body-m">{t("page.recapQuiet")}</p>
      ) : (
        <AiCreditsSpendBar parts={parts} label={t("page.recapCredits")} />
      )}
    </div>
  );
};
