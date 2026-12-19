import Link from "next/link";
import { redirect } from "next/navigation";

import { getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";

import { AiAssistantTable } from "@/components/dashboard/visibility/ai-assistant-table";
import { canUseAiVisibility } from "@/lib/ai-visibility/entitlement";
import { serverApi } from "@/lib/api/server-api";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { getCurrentStore } from "@/lib/store-context";

import { AnalyticsEmpty } from "../analytics-empty";
import { AnalyticsSection } from "../analytics-section";
import { MetricSelectionProvider } from "../metric-selection";
import { MetricStrip } from "../metric-strip";
import { parsePeriod } from "../period";
import { TrendChart } from "../trend-chart";
import { AiTrafficNote } from "./ai-traffic-note";
import { AiTrafficViewed } from "./ai-traffic-viewed";
import { percentChange, shareOf, toAiTrendPoints } from "./util.ai-trend";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface AiTrafficPageProps {
  searchParams: Promise<{ period?: string }>;
}

/**
 * Analyses → Assistants IA: the visits ChatGPT, Perplexity, Claude, Gemini or
 * Copilot sent over the period, the reservations made during them, and their
 * crawlers' reads. Counted as described in docs/analytics/visibility.md.
 */
export default async function AiTrafficPage({ searchParams }: AiTrafficPageProps) {
  const store = await getCurrentStore();
  if (!store) redirect("/onboarding");
  const t = await getTranslations("dashboard.analytics.ai");
  const tVisibility = await getTranslations("dashboard.visibility.ai");

  if (!(await canUseAiVisibility(store))) {
    return (
      <AnalyticsEmpty
        illustration="assistants"
        title={t("notIncluded.title")}
        description={t("notIncluded.description")}
      />
    );
  }

  const period = parsePeriod((await searchParams).period);
  const [api, { intl }] = await Promise.all([serverApi(), getRequestFormatLocale()]);
  const view = await api.visibility.getAiTraffic({ period });
  const share = shareOf(view.visits.total, view.visits.all);

  const improve = (
    <Button variant="outline" render={<Link href="/dashboard/visibility/ai" />}>
      {t("improve")}
    </Button>
  );

  // Nothing came from the assistants yet, not even their robots: one empty
  // state for the page rather than four zeros and two empty blocks.
  if (view.visits.total === 0 && view.crawls.total === 0) {
    return (
      <div className="flex flex-col gap-xxl">
        <AiTrafficViewed storeId={store.id} aiVisits={0} aiCrawls={0} />
        <AnalyticsEmpty
          illustration="assistants"
          title={t("empty.title")}
          description={tVisibility("empty")}
          action={improve}
        />
        <AiTrafficNote />
      </div>
    );
  }

  return (
    <MetricSelectionProvider initial="visitors">
      <div className="@container/ai-traffic flex flex-col gap-xxl sm:gap-[calc(var(--space-xxl)*1.5)]">
        <AiTrafficViewed
          storeId={store.id}
          aiVisits={view.visits.total}
          aiCrawls={view.crawls.total}
        />

        {/* Visits and bookings are the curve's tabs. */}
        <MetricStrip
          metrics={[
            {
              key: "visitors",
              label: t("stats.visits"),
              value: view.visits.total.toLocaleString(intl),
              trend: percentChange(view.visits.total, view.visits.previous),
              detail: t("stats.vsPrevious"),
              charted: true,
            },
            {
              key: "share",
              label: t("stats.share"),
              value:
                share === null
                  ? "—"
                  : new Intl.NumberFormat(intl, {
                      style: "percent",
                      maximumFractionDigits: 1,
                    }).format(share / 100),
              detail: t("stats.shareOf", { count: view.visits.all }),
            },
            {
              key: "conversions",
              label: t("stats.bookings"),
              value: view.bookings.total.toLocaleString(intl),
              detail: t("stats.bookingsSubtitle"),
              charted: true,
            },
            {
              key: "crawls",
              label: t("stats.crawls"),
              value: view.crawls.total.toLocaleString(intl),
              detail: t("stats.llmsTxt", { count: view.crawls.llmsTxt }),
            },
          ]}
        />

        {/* Side by side once the page itself is 64rem wide (the sidebar and
            the assistant panel take their share of the screen): narrower,
            the assistants' table ran its headings together. */}
        <div className="grid gap-xxl @5xl/ai-traffic:grid-cols-3 @5xl/ai-traffic:gap-[calc(var(--space-xxl)*1.5)]">
          {/* The strip's chosen tab names the curve, it needs no title. */}
          <div className="min-w-0 @5xl/ai-traffic:col-span-2">
            <TrendChart
              data={toAiTrendPoints(view, intl)}
              labels={{ visitors: t("trend.visits"), conversions: t("trend.bookings") }}
              emptyTitle={t("empty.title")}
            />
          </div>

          <AnalyticsSection title={t("byAssistant.title")}>
            <AiAssistantTable rows={view.byAssistant} />
            <div>{improve}</div>
          </AnalyticsSection>
        </div>

        <AiTrafficNote />
      </div>
    </MetricSelectionProvider>
  );
}
