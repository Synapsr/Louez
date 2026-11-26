"use client";

import { useLocale, useTranslations } from "next-intl";

import { formatCredits } from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  aiCreditsSpendParts,
  type AiCreditsSpendByUse,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";

import { AiCreditsInfoButton } from "./ai-credits-info-button";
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
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="text-[15px] leading-snug font-medium">{t("page.recapTitle")}</p>
          <AiCreditsInfoButton
            subject={t("page.recapTitle")}
            lines={[t("page.recapDescription")]}
          />
        </div>
        {!quiet && (
          <p className="text-muted-foreground flex items-baseline gap-2 text-sm">
            {t("page.recapCredits")}
            <span className="text-foreground text-xl leading-none font-extrabold tracking-tight tabular-nums">
              {formatCredits(credits, locale)}
            </span>
          </p>
        )}
      </div>
      {quiet ? (
        <p className="text-muted-foreground text-sm">{t("page.recapQuiet")}</p>
      ) : (
        <AiCreditsSpendBar parts={parts} label={t("page.recapCredits")} />
      )}
    </div>
  );
};
