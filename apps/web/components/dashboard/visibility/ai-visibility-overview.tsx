"use client";

import { useEffect, useRef } from "react";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import { Alert, AlertDescription } from "@louez/ui";
import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { ChecklistCard } from "@/components/dashboard/shared/checklist-card";
import { visibilityQueries } from "@/lib/queries/visibility.queries";

import { AiReadinessRow } from "./ai-readiness-row";
import { AiResultsCard } from "./ai-results-card";
import { useVisibilityAnalytics } from "./use-visibility-analytics";

interface AiVisibilityOverviewProps {
  storeId: string;
  /** Read by the page on the server. */
  initialView: AiVisibilityView;
  /** The storefront's llms.txt, the file assistants read; null while the store is not online. */
  llmsTxtUrl: string | null;
  /** False on an instance with `LOUEZ_SEARCH_INDEXING=off`: no engine nor assistant sees it. */
  indexingEnabled: boolean;
}

/**
 * « Être trouvé par les IA », its own page: what the store's data lacks for an
 * assistant to describe it, each with the page that fixes it, then what came
 * of it over 28 days. The per-assistant breakdown stays folded.
 */
export const AiVisibilityOverview = ({
  storeId,
  initialView,
  llmsTxtUrl,
  indexingEnabled,
}: AiVisibilityOverviewProps) => {
  const t = useTranslations("dashboard.visibility.ai");
  const analytics = useVisibilityAnalytics(storeId);
  const { data: view } = useQuery({ ...visibilityQueries.getAi(), initialData: initialView });
  const readyCount = view.readiness.filter((item) => item.ready).length;
  const itemCount = view.readiness.length;

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    analytics.aiViewed("page", {
      readyCount: initialView.readiness.filter((item) => item.ready).length,
      itemCount: initialView.readiness.length,
      aiVisits: initialView.visits.total,
      aiCrawls: initialView.crawls.total,
    });
  }, [analytics, initialView]);

  return (
    <div className="mx-auto max-w-3xl space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t("title")}</PageHeaderTitle>
          <PageHeaderDescription>{t("description")}</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>

      {!indexingEnabled && (
        <Alert variant="warning">
          <AlertDescription>{t("indexingOff")}</AlertDescription>
        </Alert>
      )}

      {/* The same models as « Se faire connaître » (a checklist, one list of
          figures), in one column: the page holds little. */}
      <div className="space-y-xxl">
        <ChecklistCard done={readyCount} heading={t("readiness.title")} total={itemCount}>
          {view.readiness.map((item, index) => (
            <AiReadinessRow
              isFirst={index === 0}
              isLast={index === view.readiness.length - 1}
              item={item}
              key={item.key}
              onFix={() => analytics.aiFixOpened("page", item.key)}
            />
          ))}
        </ChecklistCard>

        <AiResultsCard
          llmsTxtUrl={llmsTxtUrl}
          onOpenLlmsTxt={() => analytics.aiFixOpened("page", "llms_txt")}
          view={view}
        />
      </div>
    </div>
  );
};
