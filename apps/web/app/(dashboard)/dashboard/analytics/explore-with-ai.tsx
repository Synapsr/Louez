"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { useChatDock } from "@/components/dashboard/ai-chat/chat-dock-context";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";

import { parsePeriod, type Period } from "./period";

type AnalyticsPage = "sales" | "traffic" | "ai";

/** Each page's ready-made questions, asked in turn. */
const PROMPT_KEYS = {
  sales: ["prompts.sales.0", "prompts.sales.1", "prompts.sales.2"],
  traffic: ["prompts.traffic.0", "prompts.traffic.1", "prompts.traffic.2"],
  ai: ["prompts.ai.0", "prompts.ai.1", "prompts.ai.2"],
} as const satisfies Record<AnalyticsPage, readonly string[]>;

/** The period as the statistics say it in full (« 30 derniers jours »). */
const PERIOD_LABELS = {
  "7d": "week",
  "30d": "month",
  "90d": "quarter",
  "6m": "semester",
  "12m": "year",
} as const satisfies Record<Period, string>;

const storageKey = (page: AnalyticsPage) => `louez:analytics-explore:${page}`;

/** How many times this browser already asked from this page; 0 when unknown. */
const readAsked = (page: AnalyticsPage) => {
  try {
    return Number(window.localStorage.getItem(storageKey(page))) || 0;
  } catch {
    return 0;
  }
};

const writeAsked = (page: AnalyticsPage, count: number) => {
  try {
    window.localStorage.setItem(storageKey(page), String(count));
  } catch {
    // Private window or blocked storage: the first question comes back next time.
  }
};

/**
 * « Explore with AI », beside the period: opens Louez's assistant on a new
 * conversation that starts with a question about this page and period. The
 * first one shows what the assistant can do (a reading of the figures, three
 * actions, more analyses to ask for); each later click asks the next one, so
 * a loueur who comes back discovers another use. Every question ends by
 * asking the assistant for more things to look at.
 */
export const ExploreWithAi = () => {
  const t = useTranslations("dashboard.analytics.explore");
  const tStatistics = useTranslations("dashboard.statistics");
  const { ask, available } = useChatDock();
  const pathname = usePathname();
  const period = parsePeriod(useSearchParams().get("period") ?? undefined);
  const page: AnalyticsPage = pathname.includes("/analytics/traffic")
    ? "traffic"
    : pathname.includes("/analytics/ai")
      ? "ai"
      : "sales";

  const handleClick = () => {
    const asked = readAsked(page);
    const keys = PROMPT_KEYS[page];
    writeAsked(page, asked + 1);
    ask(
      t(keys[asked % keys.length], {
        period: tStatistics(`periods.${PERIOD_LABELS[period]}`),
      }),
    );
  };

  // No copilot on this dashboard (AI not configured, a demo store): nothing to open.
  if (!available) return null;

  return (
    <Button variant="outline" onClick={handleClick} className="shrink-0">
      <AiMascot state="idle" role="assistant" size={18} />
      {t("label")}
    </Button>
  );
};
