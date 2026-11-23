import { ImagePlus, MessagesSquare, PhoneCall, Sparkles, TrendingUp } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { formatCredits, secondsToMinutes } from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  aiCreditsRecapLead,
  aiCreditsRunway,
  aiCreditsSuggestions,
  type AiCreditsMonthSummary,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";

import { AiCreditsRecapSuggestions } from "./ai-credits-recap-suggestions";

interface AiCreditsRecapProps {
  /** Current-month recap, already derived from the billed ledger. */
  summary: AiCreditsMonthSummary & { callSeconds: number };
  /** The balance as the page was rendered; null = unlimited. */
  balance: number | null;
  canTopup: boolean;
  autoTopupEnabled: boolean;
  /** A usage that is switched on keeps its counter, even at 0. */
  advisorEnabled: boolean;
  voiceEnabled: boolean;
}

/**
 * What this month's credits did for the shop, and what to do next: one
 * factual sentence (with the conversations that ended in a reservation), how
 * long the balance lasts at this pace, the counters, and at most two next
 * steps chosen from the shop's real state. A month without spend is one line
 * and its suggestions, not a row of zeros.
 */
export const AiCreditsRecap = async ({
  summary,
  balance,
  canTopup,
  autoTopupEnabled,
  advisorEnabled,
  voiceEnabled,
}: AiCreditsRecapProps) => {
  const [t, locale, format] = await Promise.all([
    getTranslations("dashboard.aiCredits"),
    getLocale(),
    getFormatter(),
  ]);

  const lead = aiCreditsRecapLead(summary);
  const runway = aiCreditsRunway({ balance, spentThisMonth: summary.credits, now: new Date() });
  const suggestions = aiCreditsSuggestions({
    balance,
    runway,
    canTopup,
    autoTopupEnabled,
    advisorEnabled,
    voiceEnabled,
    imagesThisMonth: summary.images,
  });

  const useLabels = {
    conversations:
      summary.convertedConversations > 0
        ? t("page.recapLeadConversationsConverted", {
            count: summary.conversations,
            converted: summary.convertedConversations,
          })
        : t("page.recapLeadConversations", { count: summary.conversations }),
    calls: t("page.recapLeadCalls", { count: summary.calls }),
    images: t("page.recapLeadImages", { count: summary.images }),
  };

  const leadText =
    lead.kind === "uses"
      ? t("page.recapLead", {
          uses: format.list(
            lead.uses.map((use) => useLabels[use]),
            { type: "conjunction" },
          ),
        })
      : lead.kind === "creditsOnly"
        ? t("page.recapLeadCreditsOnly", { count: Math.round(summary.credits * 10) / 10 })
        : t("page.recapQuiet");

  const runwayText =
    runway === null
      ? null
      : runway.unit === "days"
        ? t("page.recapRunwayDays", { count: runway.count })
        : runway.unit === "months"
          ? t("page.recapRunwayMonths", { count: runway.count })
          : runway.unit === "lessThanDay"
            ? t("page.recapRunwayLessThanDay")
            : t("page.recapRunwayOverYear");

  const stats = [
    {
      key: "conversations",
      label: t("page.recapConversations"),
      value: String(summary.conversations),
      icon: MessagesSquare,
      shown: advisorEnabled || summary.conversations > 0,
    },
    {
      key: "calls",
      label: t("page.recapCalls"),
      value: String(summary.calls),
      icon: PhoneCall,
      shown: voiceEnabled || summary.calls > 0,
    },
    {
      key: "images",
      label: t("page.recapImages"),
      value: String(summary.images),
      icon: ImagePlus,
      shown: true,
    },
    {
      key: "credits",
      label: t("page.recapCredits"),
      value: formatCredits(summary.credits, locale),
      icon: Sparkles,
      shown: true,
    },
  ].filter((stat) => stat.shown);

  return (
    <DashboardSectionCard
      title={t("page.recapTitle")}
      icon={TrendingUp}
      accent="success"
      contentClassName="space-y-4"
    >
      <>
        <div className="space-y-1">
          <p className="text-sm leading-relaxed text-pretty">{leadText}</p>
          {runwayText && (
            <p className="text-muted-foreground text-sm leading-relaxed">{runwayText}</p>
          )}
        </div>

        {lead.kind !== "quiet" && (
          <div className="space-y-2">
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
              {stats.map(({ key, label, value, icon }) => (
                <li key={key} className="bg-muted/40 flex items-center gap-3 rounded-xl p-3">
                  <DashboardIconTile
                    icon={icon}
                    accent={key === "credits" ? "submitted" : "success"}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-lg leading-tight font-bold tabular-nums">{value}</p>
                    <p className="text-muted-foreground text-xs leading-snug">{label}</p>
                  </div>
                </li>
              ))}
            </ul>
            {summary.callSeconds > 0 && (
              <p className="text-muted-foreground text-xs">
                {t("page.recapCallTime", { minutes: secondsToMinutes(summary.callSeconds) })}
              </p>
            )}
          </div>
        )}

        <AiCreditsRecapSuggestions suggestions={suggestions} />
      </>
    </DashboardSectionCard>
  );
};
