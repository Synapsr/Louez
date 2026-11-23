import { CalendarCheck, TrendingUp } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { formatCredits, secondsToMinutes } from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  aiCreditsSpendParts,
  type AiCreditsSpendByUse,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";

import { AiCreditsSpendBar, type AiCreditsSpendBarPart } from "./ai-credits-spend-bar";

interface AiCreditsRecapProps {
  /** Current-month counters, from the billed ledger. */
  summary: {
    conversations: number;
    calls: number;
    callSeconds: number;
    images: number;
    /** Credits spent since the 1st, every use together. */
    credits: number;
  };
  /** The same month's credits, per use. */
  spend: AiCreditsSpendByUse;
  /** Of this month's conversations, the ones that ended in a reservation. */
  convertedConversations: number;
}

/**
 * This month in one look: the credits spent, where they went (one segmented
 * bar and its legend, each use with its count), and what the advisor brought
 * back, when it did. A month without spend is one line.
 */
export const AiCreditsRecap = async ({
  summary,
  spend,
  convertedConversations,
}: AiCreditsRecapProps) => {
  const [t, locale, format] = await Promise.all([
    getTranslations("dashboard.aiCredits"),
    getLocale(),
    getFormatter(),
  ]);

  const count = (value: number) => format.number(value);
  const voiceLabel = [
    summary.calls > 0 ? `${t("page.recapCalls")} · ${count(summary.calls)}` : null,
    spend.numberRental > 0 ? t("page.usageNumberRental") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const labels: Record<AiCreditsSpendBarPart["use"], string> = {
    conversations: `${t("page.recapConversations")} · ${count(summary.conversations)}`,
    voice: voiceLabel,
    photos: `${t("page.recapImages")} · ${count(summary.images)}`,
  };

  const parts: AiCreditsSpendBarPart[] = aiCreditsSpendParts(spend).map((part) => ({
    ...part,
    label: labels[part.use],
    note:
      part.use === "voice" && summary.callSeconds > 0
        ? t("page.recapCallTime", { minutes: secondsToMinutes(summary.callSeconds) })
        : undefined,
  }));

  return (
    <DashboardSectionCard
      title={t("page.recapTitle")}
      description={t("page.recapDescription")}
      icon={TrendingUp}
      accent="success"
      className="@container/recap"
      contentClassName="space-y-5"
    >
      {summary.credits <= 0 ? (
        <p className="text-muted-foreground text-sm">{t("page.recapQuiet")}</p>
      ) : (
        <>
          <div className="grid gap-3 @lg/recap:grid-cols-2 @lg/recap:items-stretch">
            <div className="flex flex-col justify-center">
              <p className="text-muted-foreground text-sm font-medium">{t("page.recapCredits")}</p>
              <p className="mt-1 text-4xl leading-none font-bold tracking-tight">
                {formatCredits(summary.credits, locale)}
              </p>
            </div>
            {convertedConversations > 0 && (
              <div className="bg-badge-success-background/50 flex items-center gap-3 rounded-xl p-3.5">
                <CalendarCheck
                  aria-hidden
                  className="text-badge-success-foreground size-5 shrink-0"
                />
                <p className="text-foreground/80 min-w-0 text-sm leading-snug">
                  {t.rich("page.recapConverted", {
                    count: convertedConversations,
                    value: (chunks) => (
                      <span className="text-foreground mr-0.5 text-2xl leading-none font-bold">
                        {chunks}
                      </span>
                    ),
                  })}
                </p>
              </div>
            )}
          </div>

          {parts.length > 0 && <AiCreditsSpendBar parts={parts} label={t("page.recapCredits")} />}
        </>
      )}
    </DashboardSectionCard>
  );
};
