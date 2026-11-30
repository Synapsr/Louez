"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import { Badge, Button } from "@louez/ui";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";

import { useVisibilityAnalytics } from "./use-visibility-analytics";

interface AiVisibilityCardProps {
  storeId: string;
  /** Read by the page on the server. */
  view: AiVisibilityView;
}

/**
 * « Être trouvé par les IA » on « Se faire connaître », in one card: how
 * ready the store is, what the assistants brought over 28 days, the way to
 * its page and to its Analyses page. Readiness and results stay together:
 * apart, the figures ended far from the line that leads to them.
 */
export const AiVisibilityCard = ({ storeId, view }: AiVisibilityCardProps) => {
  const t = useTranslations("dashboard.visibility.ai");
  const analytics = useVisibilityAnalytics(storeId);
  const readyCount = view.readiness.filter((item) => item.ready).length;
  const itemCount = view.readiness.length;
  const allReady = readyCount === itemCount;

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    analytics.aiViewed("summary", {
      readyCount,
      itemCount,
      aiVisits: view.visits.total,
      aiCrawls: view.crawls.total,
    });
  }, [analytics, readyCount, itemCount, view]);

  const stats = [
    { value: view.visits.total, label: t("stats.visits") },
    { value: view.bookings.total, label: t("stats.bookings") },
    { value: view.crawls.total, label: t("stats.crawls") },
  ];

  return (
    <DashboardSectionCard
      accent="progress"
      action={
        <Badge variant={allReady ? "success" : "tertiary"}>
          {t("readyCount", { ready: readyCount, total: itemCount })}
        </Badge>
      }
      contentClassName="space-y-4"
      description={t("stats.period")}
      icon={Sparkles}
      title={t("title")}
    >
      <p className="text-muted-foreground text-sm text-pretty">{t("description")}</p>
      <dl className="divide-y rounded-xl border">
        {stats.map((stat) => (
          <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5" key={stat.label}>
            <dt className="text-muted-foreground text-sm">{stat.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => analytics.aiFixOpened("summary", "ai_page")}
          render={<Link href="/dashboard/visibility/ai" />}
          size="sm"
          variant={allReady ? "outline" : "default"}
        >
          {allReady ? t("summary.openPage") : t("summary.complete")}
        </Button>
        <Button
          onClick={() => analytics.aiFixOpened("summary", "analytics")}
          render={<Link href="/dashboard/analytics/ai" />}
          size="sm"
          variant="outline"
        >
          {t("results.openAnalytics")}
        </Button>
      </div>
    </DashboardSectionCard>
  );
};
