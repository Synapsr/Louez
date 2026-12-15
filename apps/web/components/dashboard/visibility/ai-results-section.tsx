"use client";

import { useState, type ComponentType } from "react";

import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiAssistant, AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import { Button } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { ChatGptIcon, ClaudeIcon, GrokIcon, LeChatIcon } from "@louez/ui/icons";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";

import styles from "./ai-results-section.module.css";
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

/** Assistants that open with a question already typed (`?q=`). */
const ASK_URLS = {
  chatgpt: "https://chatgpt.com/?q=",
  claude: "https://claude.ai/new?q=",
} as const;

/** The bare mark, for a button. */
const AssistantGlyph = ({ assistant }: { assistant: AiAssistant }) => {
  const Mark = ASSISTANT_MARKS[assistant];
  return Mark ? <Mark aria-hidden className="size-4" /> : null;
};

/**
 * « Ce que les IA vous ont apporté », on « Être trouvé par les IA »: a flat
 * section, one frame holding the three figures side by side, then each
 * assistant with its visits (a bar) and its robots' reads. Before the first
 * visit or read, the assistants' marks, the wait to expect, and something to
 * do meanwhile: ask them about the store, the question already written.
 */
export const AiResultsSection = ({
  view,
  storeName,
  onAsk,
}: {
  view: AiVisibilityView;
  storeName: string;
  onAsk?: (assistant: keyof typeof ASK_URLS) => void;
}) => {
  const t = useTranslations("dashboard.visibility.ai");
  const tAnalytics = useTranslations("dashboard.analytics.ai");
  const rows = toAiAssistantRows(view);
  // Each click on the marks sends one ripple out; a new key replays it.
  const [ripple, setRipple] = useState(0);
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
    <section className="space-y-l">
      <div className="flex flex-col gap-m sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-body-l font-medium">{t("results.title")}</h2>
          <p className="text-muted-foreground text-body-m">{t("stats.period")}</p>
        </div>
        <Button
          className="self-start sm:self-auto"
          render={<Link href="/dashboard/analytics/ai" />}
          size="sm"
          touch
          variant="outline"
        >
          {t("results.openAnalytics")}
          <ArrowRight />
        </Button>
      </div>

      <div className={LIST_TABLE_FRAME}>
        {/* The three figures, side by side, a hairline between two. */}
        <dl className="grid grid-cols-3 divide-x divide-border/70">
          {figures.map((figure) => (
            <div className="flex flex-col gap-xs px-l py-l sm:px-xl" key={figure.label}>
              <dt className="text-muted-foreground order-2 text-body-s sm:text-body-m">
                {figure.label}
              </dt>
              <dd className="order-1 text-body-xxl font-heavy tabular-nums">{figure.value}</dd>
            </div>
          ))}
        </dl>

        {isEmpty ? (
          <div className="flex flex-col items-center gap-xl overflow-hidden edge-t-s border-border/70 px-xl py-xxl text-center">
            {/* The assistants as round marks, overlapping. A click on them sends
                a ripple out (a small touch, decorative); the block is clipped so
                it never runs over the figures above. */}
            <div
              aria-hidden
              className={styles.marks}
              onClick={() => setRipple((count) => count + 1)}
            >
              {ripple > 0 && (
                <span className={styles.ripples} key={ripple}>
                  <span className={styles.ripple} />
                  <span className={styles.ripple} />
                </span>
              )}
              {(["chatgpt", "claude", "mistral", "grok"] as const).map((assistant, index) => {
                const Mark = ASSISTANT_MARKS[assistant];
                return (
                  <span
                    className={`${styles.mark} bg-card text-foreground flex size-11 items-center justify-center rounded-full ring-2 ring-card edge-s`}
                    key={assistant}
                    style={{ animationDelay: `${index * 90}ms` }}
                  >
                    {Mark ? <Mark className="size-5" /> : nameOf(assistant).charAt(0)}
                  </span>
                );
              })}
            </div>
            <div className="max-w-sm space-y-xs">
              <p className="text-body-l font-medium">{t("emptyTitle")}</p>
              <p className="text-muted-foreground text-body-m text-pretty">{t("emptyWait")}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-s">
              {(Object.keys(ASK_URLS) as (keyof typeof ASK_URLS)[]).map((assistant) => (
                <Button
                  key={assistant}
                  onClick={() => onAsk?.(assistant)}
                  render={
                    <a
                      href={`${ASK_URLS[assistant]}${encodeURIComponent(t("ask.prompt", { storeName }))}`}
                      rel="noopener noreferrer"
                      target="_blank"
                    />
                  }
                  touch
                  variant="outline"
                >
                  <AssistantGlyph assistant={assistant} />
                  {t("ask.action", { assistant: AI_ASSISTANT_NAMES[assistant] })}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="edge-t-s border-border/70 px-xl py-l">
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
      </div>
    </section>
  );
};
