"use client";

import { useEffect, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ExternalLink, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import { Alert, AlertDescription, Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { visibilityQueries } from "@/lib/queries/visibility.queries";

import { AiReadinessRow } from "./ai-readiness-row";
import { AiResultsSection } from "./ai-results-section";
import { AiVisibilityHowItWorks } from "./ai-visibility-how-it-works";
import { useVisibilityAnalytics } from "./use-visibility-analytics";

interface AiVisibilityOverviewProps {
  storeId: string;
  /** Written into the question the empty state asks an assistant. */
  storeName: string;
  /** Read by the page on the server. */
  initialView: AiVisibilityView;
  /** The storefront's llms.txt, the file assistants read; null while the store is not online. */
  llmsTxtUrl: string | null;
  /** False on an instance with `LOUEZ_SEARCH_INDEXING=off`: no engine nor assistant sees it. */
  indexingEnabled: boolean;
}

/**
 * « Être trouvé par les IA », its own page: why it is worth it (three drawn
 * steps), what the store's data lacks for an assistant to describe it, each
 * with the button that fixes it (once all is there, one line that folds the
 * list), then what came of it over 28 days. « Revérifier » sits in the
 * header: it reads the whole page again.
 */
export const AiVisibilityOverview = ({
  storeId,
  storeName,
  initialView,
  llmsTxtUrl,
  indexingEnabled,
}: AiVisibilityOverviewProps) => {
  const t = useTranslations("dashboard.visibility.ai");
  const analytics = useVisibilityAnalytics(storeId);
  // Readiness is computed from the store's data on every read: refetching
  // the view is the re-check, after a fix made in another tab.
  const {
    data: view,
    refetch,
    isRefetching,
  } = useQuery({ ...visibilityQueries.getAi(), initialData: initialView });
  const readyCount = view.readiness.filter((item) => item.ready).length;
  const itemCount = view.readiness.length;
  const allReady = readyCount === itemCount;
  // A ready store has nothing to do here: the list waits behind its summary.
  const [showDetails, setShowDetails] = useState(false);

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
        <PageHeaderActions>
          <Button disabled={isRefetching} onClick={() => void refetch()} variant="outline">
            <RefreshCw aria-hidden className={cn(isRefetching && "animate-spin")} />
            {isRefetching ? t("readiness.checking") : t("readiness.recheck")}
          </Button>
        </PageHeaderActions>
      </PageHeader>

      {!indexingEnabled && (
        <Alert variant="warning">
          <AlertDescription>{t("indexingOff")}</AlertDescription>
        </Alert>
      )}

      <AiVisibilityHowItWorks />

      <section className="space-y-l">
        <div className="flex flex-col gap-m sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-body-l font-medium">{t("readiness.title")}</h2>
            <p aria-live="polite" className="text-muted-foreground text-body-m">
              {t("readyCount", { ready: readyCount, total: itemCount })}
            </p>
          </div>
          {/* The file assistants read, written from these same facts. */}
          {llmsTxtUrl && (
            <Button
              onClick={() => analytics.aiFixOpened("page", "llms_txt")}
              render={<a href={llmsTxtUrl} rel="noopener noreferrer" target="_blank" />}
              size="sm"
              touch
              variant="ghost"
            >
              {t("readiness.llmsTxt")}
              <ExternalLink />
            </Button>
          )}
        </div>

        <ul className={cn(LIST_TABLE_FRAME, "divide-y divide-border/70")}>
          {allReady && (
            <li className="flex items-center gap-l px-xl py-l">
              <CircleCheck aria-hidden className="text-success size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-body-m font-medium">{t("readiness.allReady.title")}</p>
                <p className="text-muted-foreground text-body-m text-pretty">
                  {t("readiness.allReady.description", { total: itemCount })}
                </p>
              </div>
              <Button
                aria-expanded={showDetails}
                className="shrink-0"
                onClick={() => setShowDetails((shown) => !shown)}
                size="sm"
                touch
                variant="ghost"
              >
                {showDetails ? t("readiness.hideDetails") : t("readiness.showDetails")}
              </Button>
            </li>
          )}
          {(!allReady || showDetails) &&
            view.readiness.map((item) => (
              <AiReadinessRow
                item={item}
                key={item.key}
                onFix={() => analytics.aiFixOpened("page", item.key)}
              />
            ))}
        </ul>
      </section>

      <AiResultsSection
        onAsk={(assistant) => analytics.aiFixOpened("page", `ask_${assistant}`)}
        storeName={storeName}
        view={view}
      />
    </div>
  );
};
