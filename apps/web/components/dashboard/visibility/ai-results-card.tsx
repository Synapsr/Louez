"use client";

import type { ComponentType } from "react";

import Link from "next/link";

import { ArrowRight, ExternalLink, FileText, Info, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiAssistant, AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import { Button } from "@louez/ui";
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
    <span
      aria-hidden
      className="bg-card flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold shadow-[inset_0_0_0_1px_var(--color-border)]"
    >
      {Mark ? <Mark className="size-4" /> : label.charAt(0)}
    </span>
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
          className="h-auto p-0"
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
      <dl className="grid grid-cols-3 divide-x rounded-xl border">
        {figures.map((figure) => (
          <div className="flex flex-col gap-1 px-3 py-3 sm:px-4" key={figure.label}>
            <dt className="text-muted-foreground order-2 text-xs leading-snug sm:text-sm">
              {figure.label}
            </dt>
            <dd className="order-1 text-2xl font-semibold tabular-nums">{figure.value}</dd>
          </div>
        ))}
      </dl>

      {isEmpty ? (
        <div className="flex flex-col items-center gap-3 px-4 py-2 text-center">
          <div aria-hidden className="flex -space-x-1 [&_span>span]:size-9 [&_svg]:size-5">
            {(["chatgpt", "claude", "mistral", "grok"] as const).map((assistant) => (
              <span className="ring-card rounded-lg ring-2" key={assistant}>
                <AssistantMark assistant={assistant} label={nameOf(assistant)} />
              </span>
            ))}
          </div>
          <p className="text-muted-foreground max-w-sm text-sm text-pretty">{t("empty")}</p>
        </div>
      ) : (
        <div>
          <div className="text-muted-foreground mb-2 grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] gap-3 text-xs">
            <span>{tAnalytics("byAssistant.title")}</span>
            <span className="text-right">{t("table.visits")}</span>
            <span className="text-right">{t("table.reads")}</span>
          </div>
          <ul className="space-y-2.5">
            {rows.map((row) => (
              <li
                className="grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] items-center gap-3 text-sm"
                key={row.assistant}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <AssistantMark assistant={row.assistant} label={nameOf(row.assistant)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{nameOf(row.assistant)}</span>
                    <span className="bg-muted mt-1 block h-1 overflow-hidden rounded-full">
                      <span
                        className="bg-primary block h-full rounded-full"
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
      <div className="space-y-3 border-t pt-4 text-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2">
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
        <p className="text-muted-foreground flex items-start gap-2 text-xs">
          <Info aria-hidden className="mt-px size-3.5 shrink-0" />
          {t("note")}
        </p>
      </div>
    </DashboardSectionCard>
  );
};
