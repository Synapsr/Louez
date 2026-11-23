import { ImagePlus, MessagesSquare, PhoneCall, Sparkles, TrendingUp } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { formatCredits, secondsToMinutes } from "@/components/dashboard/ai-credits/util.ai-credits";

interface AiCreditsRecapProps {
  /** Current-month recap, already derived from the billed ledger. */
  summary: {
    conversations: number;
    calls: number;
    callSeconds: number;
    images: number;
    credits: number;
  };
  /** A usage that is switched on keeps its counter, even at 0. */
  advisorEnabled: boolean;
  voiceEnabled: boolean;
}

/**
 * What this month's credits did for the shop. A counter shows when it has
 * something to count or its feature is on, so an early month reads "0
 * conversations, 0 photos" rather than a lone "0 credits spent".
 */
export const AiCreditsRecap = async ({
  summary,
  advisorEnabled,
  voiceEnabled,
}: AiCreditsRecapProps) => {
  const [t, locale] = await Promise.all([getTranslations("dashboard.aiCredits"), getLocale()]);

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
      description={t("page.recapDescription")}
      icon={TrendingUp}
      accent="success"
      contentClassName="space-y-3"
    >
      <>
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
      </>
    </DashboardSectionCard>
  );
};
