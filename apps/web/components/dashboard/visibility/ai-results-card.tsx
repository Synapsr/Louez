"use client";

import type { ComponentType } from "react";

import Link from "next/link";

import { ArrowRight, ExternalLink, FileText, Info, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiAssistant, AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import { Button } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { IconTile } from "@louez/ui/components/icon-tile";
import { ChatGptIcon, ClaudeIcon, GrokIcon, LeChatIcon } from "@louez/ui/icons";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";

import { AI_ASSISTANT_NAMES, toAiAssistantRows } from "./util.ai-assistant-rows";

/** The assistants whose mark ships with the app; the others get their initial. */
const ASSISTANT_MARKS: Partial<Record<AiAssistant, ComponentType<{ className?: string }>>> = {
  chatgpt: ChatGptIcon,
  claude: ClaudeIcon,
  grok: GrokIcon,
  mistral: LeChatIcon,
};

const AssistantMark = ({ assistant, label }: { assistant: AiAssistant; label: string }) => {
  const Mark = ASSISTANT_MARKS[assistant];
  return (
    // 28px, between the tile's xs and sm steps: the rows are dense.
    <IconTile size="xs" variant="key" className="size-7 text-body-s font-heavy">
      {Mark ? <Mark className="size-4" /> : label.charAt(0)}
    </IconTile>
  );
};

interface AiResultsCardProps {
  view: AiVisibilityView;
  llmsTxtUrl: string | null;
  onOpenLlmsTxt: () => void;
}

/**
 * « Ce que les IA vous ont apporté », on « Être trouvé par les IA »: the
 * three figures side by side, then each assistant with its visits (a bar)
 * and its robots' reads, the llms.txt page, how it is counted, and the way to
 * Analyses. Nothing folded: the page holds little. Before the first visit or
 * read, the assistants' marks and the wait to expect.
 */
export const AiResultsCard = ({ view, llmsTxtUrl, onOpenLlmsTxt }: AiResultsCardProps) => {
  const t = useTranslations("dashboard.visibility.ai");
  const tAnalytics = useTranslations("dashboard.analytics.ai");
  const rows = toAiAssistantRows(view);
  const maxVisits = Math.max(0, ...rows.map((row) => row.visits));
  const isEmpty = view.visits.total === 0 && view.crawls.total === 0 && view.bookings.total === 0;
  const nameOf = (assistant: AiAssistant) =>
    assistant === "other" ? t("assistants.other") : AI_ASSISTANT_NAMES[assistant];

  const figures = [
    { label: t("stats.visits"), value: view.visits.total },
    { label: t("stats.bookings"), value: view.bookings.total },
    { label: t("stats.crawls"), value: view.crawls.total },
  ];

  return (
    <DashboardSectionCard
      accent="progress"
      action={
        <Button
          className="h-auto p-zero"
          render={<Link href="/dashboard/analytics/ai" />}
          size="sm"
          variant="link"
        >
          {t("results.openAnalytics")}
          <ArrowRight />
        </Button>
      }
      contentClassName="space-y-5"
      description={t("stats.period")}
      icon={Sparkles}
      title={t("results.title")}
    >
      {/* The three figures, side by side, no box around each. */}
      <DescriptionList
        className="grid-cols-3 gap-zero divide-x corner-l edge-s sm:grid-cols-3"
        layout="grid"
      >
        {figures.map((figure) => (
          <DescriptionItem className="gap-xs px-l py-l sm:px-xl" key={figure.label}>
            <DescriptionTerm className="order-2 text-body-s sm:text-body-m">
              {figure.label}
            </DescriptionTerm>
            <DescriptionDetails className="order-1 text-body-xxl font-heavy tabular-nums">
              {figure.value}
            </DescriptionDetails>
          </DescriptionItem>
        ))}
      </DescriptionList>

      {isEmpty ? (
        <div className="flex flex-col items-center gap-l px-xl py-m text-center">
          <div aria-hidden className="flex -space-x-xs [&_span>span]:size-9 [&_svg]:size-5">
            {(["chatgpt", "claude", "mistral", "grok"] as const).map((assistant) => (
              <span className="ring-card corner-m ring-2" key={assistant}>
                <AssistantMark assistant={assistant} label={nameOf(assistant)} />
              </span>
            ))}
          </div>
          <p className="text-muted-foreground max-w-sm text-body-m text-pretty">{t("empty")}</p>
        </div>
      ) : (
        <div>
          <div className="text-muted-foreground mb-m grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] gap-l text-body-s">
            <span>{tAnalytics("byAssistant.title")}</span>
            <span className="text-right">{t("table.visits")}</span>
            <span className="text-right">{t("table.reads")}</span>
          </div>
          <ul className="space-y-l">
            {rows.map((row) => (
              <li
                className="grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] items-center gap-l text-body-m"
                key={row.assistant}
              >
                <span className="flex min-w-0 items-center gap-l">
                  <AssistantMark assistant={row.assistant} label={nameOf(row.assistant)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{nameOf(row.assistant)}</span>
                    <span className="bg-muted mt-xs block h-1 overflow-hidden corner-full">
                      <span
                        className="bg-primary block h-full corner-full"
                        style={{
                          width: maxVisits > 0 ? `${(row.visits / maxVisits) * 100}%` : "0%",
                        }}
                      />
                    </span>
                  </span>
                </span>
                <span className="text-right font-medium tabular-nums">{row.visits}</span>
                <span className="text-muted-foreground text-right tabular-nums">{row.hits}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* The page written for the assistants, and how the figures are counted. */}
      <div className="space-y-l edge-t-s pt-xl text-body-m">
        <div className="flex flex-col gap-m sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-m">
            <FileText aria-hidden className="text-muted-foreground size-4 shrink-0" />
            {t("llmsTxt.reads", { count: view.crawls.llmsTxt })}
          </p>
          {llmsTxtUrl && (
            <Button
              className="self-start"
              onClick={onOpenLlmsTxt}
              render={<a href={llmsTxtUrl} rel="noopener noreferrer" target="_blank" />}
              size="sm"
              variant="outline"
            >
              {t("llmsTxt.open")}
              <ExternalLink />
            </Button>
          )}
        </div>
        <p className="text-muted-foreground flex items-start gap-m text-body-s">
          <Info aria-hidden className="mt-px size-3.5 shrink-0" />
          {t("note")}
        </p>
      </div>
    </DashboardSectionCard>
  );
};
