"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import type { UIMessage } from "@ai-sdk/react";
import { Eye, PencilLine, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";

import { ExternalLinkIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import {
  AiMascot,
  AiOrbMark,
  type AiMascotState,
} from "@/components/dashboard/ai-mascot/ai-mascot";
import { usePublicEnv } from "@/components/shared/public-env-provider";
import { useStore } from "@/contexts/store-context";
import { approvalCardOf, isChatFollowUp, type ApprovalCard } from "@/lib/ai/approval-card";

import { AiReportButton } from "@/components/dashboard/ai-report/ai-report-button";
import { reportableTextOf } from "@/components/dashboard/ai-report/util.ai-report";

import { ChatApprovalCard } from "./chat-approval-card";
import { ChatOrb } from "./chat-orb";
import { resolveChatLink } from "./util.chat-link";
import { toolTraceOf, type WriteTrace } from "./util.tool-trace";

const LINK_CLASS =
  "decoration-muted-foreground/40 hover:decoration-foreground font-medium underline underline-offset-2 transition-colors";

/** How long the mascot stays happy after a change the assistant made. */
const HAPPY_MS = 2400;

type ApprovalContinue = (card: ApprovalCard, options?: { manual?: boolean }) => void;

interface ChatMessagesProps {
  messages: UIMessage[];
  isLoading: boolean;
  /** Goes on once the person approved a payment the assistant prepared (`continueApproval`). */
  onApprovalContinue: ApprovalContinue;
  /** The follow-up turns this chat sent, by message id (`followUpIds`). */
  followUpIds: ReadonlySet<string>;
  /** The approvals whose follow-up turn left (`continuedIds`). */
  continuedIds: ReadonlySet<string>;
  /** The API refused the last question: it is marked "not sent". */
  failed?: boolean;
  /** Sends the refused question again; without it the mark offers no retry. */
  onRetry?: () => void;
  /** Another face speaks for the chat (the error strip's): no mascot here. */
  hideMascot?: boolean;
  /** The stored conversation, once the API gave it an id: a report names it. */
  conversationId?: string | null;
}

/**
 * The conversation, as a log a screen reader follows (each finished answer
 * is read; `aria-busy` holds it while one streams). One mascot at most: on
 * the answer in progress, or on the last one. It thinks until the answer's
 * first words, speaks while they arrive, and is happy once after a change
 * the assistant made. Older answers stay without an avatar.
 */
export const ChatMessages = ({
  messages,
  isLoading,
  onApprovalContinue,
  followUpIds,
  continuedIds,
  failed = false,
  onRetry,
  hideMascot = false,
  conversationId = null,
}: ChatMessagesProps) => {
  const t = useTranslations("dashboard.aiChat");
  const last = messages[messages.length - 1];
  const waitsForAnswer = isLoading && last?.role === "user";

  // Happy once, when an answer that changed something has just ended.
  const [happyId, setHappyId] = useState<string | null>(null);
  const [wasLoading, setWasLoading] = useState(isLoading);
  if (wasLoading !== isLoading) {
    setWasLoading(isLoading);
    if (!isLoading && last?.role === "assistant" && toolTraceOf(last.parts).writes.length > 0) {
      setHappyId(last.id);
    }
  }
  useEffect(() => {
    if (!happyId) return;
    const timer = window.setTimeout(() => setHappyId(null), HAPPY_MS);
    return () => window.clearTimeout(timer);
  }, [happyId]);

  return (
    <>
      <div role="log" aria-label={t("title")} aria-busy={isLoading} className="space-y-xl pb-m">
        {messages.map((message, index) => {
          const isLast = index === messages.length - 1;
          const isUser = message.role === "user";
          const carriesMascot = !isUser && isLast && !hideMascot;
          const hasText = message.parts.some((part) => part.type === "text" && part.text.trim());
          // An answer can be reported once it is written: never while it streams.
          const reportable = !isUser && hasText && !(isLast && isLoading);
          const mascotState: AiMascotState = isLoading
            ? hasText
              ? "speak"
              : "think"
            : happyId === message.id
              ? "happy"
              : "idle";

          return (
            <div key={message.id}>
              <div className={cn("flex", isUser ? "justify-end" : "justify-start gap-l")}>
                {/* The live orb on the answer being written; earlier answers keep a
                    still mark in the same slot, so their text never shifts. */}
                {carriesMascot ? (
                  <ChatOrb className="mt-xxs">
                    <AiMascot state={mascotState} size={28} />
                  </ChatOrb>
                ) : (
                  !isUser && <AiOrbMark className="mt-xxs" />
                )}
                <div
                  className={cn(
                    "text-body-m",
                    isUser
                      ? // Neutral, not `bg-primary`: `--primary` is near-white in dark
                        // mode, which turned the merchant's own bubble into a glare.
                        "bg-muted text-foreground max-w-[80%] corner-xl corner-br-s px-xl py-m"
                      : // The answer itself carries the turn: full width reads as
                        // the page speaking, a capped column as a stray bubble.
                        "text-foreground min-w-0 flex-1 pt-xxs",
                  )}
                >
                  {isChatFollowUp(message, followUpIds) ? (
                    // The turn the chat sent once the person approved: one quiet line.
                    <ApprovalFollowUp />
                  ) : (
                    <MessageParts
                      parts={message.parts}
                      onApprovalContinue={onApprovalContinue}
                      continuedIds={continuedIds}
                    />
                  )}
                  {carriesMascot && isLoading && !hasText && <AnsweringLine />}
                  {!isUser && <ToolTraceLines parts={message.parts} />}
                  {reportable && (
                    <AiReportButton
                      className="mt-s"
                      target={{
                        surface: "assistant_chat",
                        content: reportableTextOf(message.parts),
                        conversationId,
                        messageId: message.id,
                      }}
                    />
                  )}
                </div>
              </div>
              {isUser && isLast && failed && <NotSentMark onRetry={onRetry} />}
            </div>
          );
        })}

        {waitsForAnswer && (
          <div className="flex items-center gap-l">
            {!hideMascot && (
              <ChatOrb>
                <AiMascot state="think" size={28} />
              </ChatOrb>
            )}
            <AnsweringLine />
          </div>
        )}
      </div>
      {/* Said once per answer, never stealing the focus. */}
      <p role="status" className="sr-only">
        {isLoading ? t("answering") : ""}
      </p>
    </>
  );
};

/** The waiting line, for the eyes: the status region says it to a screen reader. */
const AnsweringLine = () => {
  const t = useTranslations("dashboard.aiChat");
  return (
    <p aria-hidden className="text-muted-foreground text-body-m">
      {t("answering")}
    </p>
  );
};

/** Under a question the API refused: it was not sent, and one click sends it again. */
const NotSentMark = ({ onRetry }: { onRetry?: () => void }) => {
  const t = useTranslations("dashboard.aiChat");
  const tErrors = useTranslations("errors");
  return (
    <div className="mt-xs flex items-center justify-end gap-l text-body-s">
      <span className="text-destructive inline-flex items-center gap-xs">
        <TriangleAlert aria-hidden className="size-3.5" />
        {t("notSent")}
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={cn(
            LINK_CLASS,
            "focus-visible:ring-ring corner-s focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
          )}
        >
          {tErrors("tryAgain")}
        </button>
      )}
    </div>
  );
};

/**
 * What the answer did, from the tool calls that came with it: one line for
 * what it looked up, one per change, linked to the record when the tool
 * named it.
 */
const ToolTraceLines = ({ parts }: { parts: UIMessage["parts"] }) => {
  const t = useTranslations("dashboard.aiChat.trace");
  const format = useFormatter();
  const { reads, writes } = toolTraceOf(parts);
  if (reads.length === 0 && writes.length === 0) return null;

  return (
    <ul className="mt-m flex flex-wrap gap-s" aria-label={t("label")}>
      {reads.length > 0 && (
        <li
          className={cn(
            "inline-flex items-center gap-s",
            "corner-m px-m py-xs",
            "text-body-s",
            "bg-muted text-muted-foreground",
          )}
        >
          <Eye aria-hidden className="size-3.5 shrink-0" />
          {t("read", {
            topics: format.list(
              reads.map((topic) => t(`topics.${topic}`)),
              { type: "conjunction" },
            ),
          })}
        </li>
      )}
      {writes.map((write, i) => (
        <li
          key={i}
          className={cn(
            "inline-flex items-center gap-s",
            "corner-m px-m py-xs",
            "text-body-s",
            "bg-primary/8 text-primary",
          )}
        >
          <PencilLine aria-hidden className="size-3.5 shrink-0" />
          <WriteLabel write={write} />
        </li>
      ))}
    </ul>
  );
};

const WriteLabel = ({ write }: { write: WriteTrace }) => {
  const t = useTranslations("dashboard.aiChat.trace");
  const tStatus = useTranslations("dashboard.reservations.status");
  const { NEXT_PUBLIC_APP_URL: appUrl, NEXT_PUBLIC_APP_DOMAIN: appDomain } = usePublicEnv();
  const { storeId: currentStoreId } = useStore();
  const what = t(`writes.${write.kind}`, {
    number: write.number ?? "",
    name: write.name ?? "",
    status: write.status ? tStatus(write.status) : "",
  });
  const label = t("write", { what });
  const target = write.href
    ? resolveChatLink(write.href, { appUrl, appDomain, currentStoreId })
    : null;
  if (target?.kind !== "app") return <span>{label}</span>;
  return (
    <Link href={target.href} className="underline-offset-2 hover:underline">
      {label}
    </Link>
  );
};

const MessageParts = ({
  parts,
  onApprovalContinue,
  continuedIds,
}: {
  parts: UIMessage["parts"];
  onApprovalContinue: ApprovalContinue;
  continuedIds: ReadonlySet<string>;
}) => (
  <>
    {parts.map((part, i) => {
      if (part.type === "text") {
        return <TextContent key={i} text={part.text} />;
      }
      const card = approvalCardOf(part);
      if (card) {
        return (
          <ChatApprovalCard
            key={i}
            card={card}
            onContinue={onApprovalContinue}
            continued={continuedIds.has(card.approvalId)}
          />
        );
      }
      return null;
    })}
  </>
);

const ApprovalFollowUp = () => {
  const t = useTranslations("dashboard.aiChat.approval");
  return <p className="text-muted-foreground text-body-s">{t("followUp")}</p>;
};

/**
 * Render inline formatting: [link](url), **bold**, `code`, *italic*. A link
 * to this app's dashboard navigates in the app (another store's page loads
 * in full), a link to one of its storefronts opens a new tab, anything else
 * stays plain text (`resolveChatLink`).
 */
const InlineFormat = ({ text }: { text: string }) => {
  const t = useTranslations("dashboard.aiChat");
  const { NEXT_PUBLIC_APP_URL: appUrl, NEXT_PUBLIC_APP_DOMAIN: appDomain } = usePublicEnv();
  const { storeId: currentStoreId } = useStore();
  // Links first: their label may itself contain ** or `, and matching those
  // before the link would split it in half.
  const parts = text.split(/(\[[^\]]+\]\([^)]+\)|\*\*.*?\*\*|`[^`]+`|\*[^*]+\*)/);
  return (
    <>
      {parts.map((segment, j) => {
        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(segment);
        if (link) {
          const [, label, href] = link;
          const target = resolveChatLink(href, { appUrl, appDomain, currentStoreId });
          if (!target) return label;
          if (target.kind === "app") {
            return (
              <Link key={j} href={target.href} className={LINK_CLASS}>
                {label}
              </Link>
            );
          }
          if (target.kind === "document") {
            // Another store: a full page load, so the current store's client
            // state never carries over.
            return (
              <a key={j} href={target.href} className={LINK_CLASS}>
                {label}
              </a>
            );
          }
          return (
            <a
              key={j}
              href={target.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(LINK_CLASS, "inline-flex items-center gap-xxs")}
            >
              {label}
              <ExternalLinkIcon aria-hidden className="size-3 shrink-0" />
              <span className="sr-only">({t("opensInNewTab")})</span>
            </a>
          );
        }
        if (segment.startsWith("**") && segment.endsWith("**")) {
          return (
            <strong key={j} className="font-heavy">
              {segment.slice(2, -2)}
            </strong>
          );
        }
        if (segment.startsWith("`") && segment.endsWith("`")) {
          return (
            <code
              key={j}
              className="bg-foreground/8 text-foreground corner-s px-s py-xxs text-body-s"
            >
              {segment.slice(1, -1)}
            </code>
          );
        }
        if (segment.startsWith("*") && segment.endsWith("*") && segment.length > 2) {
          return <em key={j}>{segment.slice(1, -1)}</em>;
        }
        return segment;
      })}
    </>
  );
};

const TextContent = ({ text }: { text: string }) => {
  if (!text) return null;

  const lines = text.split("\n");
  const elements: ReactNode[] = [];
  let listItems: string[] = [];
  let listType: "ul" | "ol" = "ul";
  let listStart = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const Tag = listType;
    elements.push(
      <Tag
        key={`list-${listStart}`}
        className={cn(
          "marker:text-muted-foreground/60 my-s ml-xl space-y-xs",
          listType === "ul" ? "list-disc" : "list-decimal",
        )}
      >
        {listItems.map((item, j) => (
          <li key={j}>
            <InlineFormat text={item} />
          </li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Empty line
    if (!trimmed) {
      flushList();
      elements.push(<br key={i} />);
      continue;
    }

    // Headers: ## or ###
    const headerMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headerMatch) {
      flushList();
      const level = headerMatch[1].length;
      const content = headerMatch[2];
      const className =
        level === 1
          ? "mt-l mb-xs text-body-m font-heavy"
          : level === 2
            ? "mt-l mb-xs text-body-m font-heavy"
            : "text-muted-foreground mt-m mb-xxs text-body-s font-medium uppercase";
      elements.push(
        <p key={i} className={className}>
          <InlineFormat text={content} />
        </p>,
      );
      continue;
    }

    // Unordered list: - item or * item
    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (listItems.length === 0) {
        listStart = i;
        listType = "ul";
      }
      listItems.push(ulMatch[1]);
      continue;
    }

    // Ordered list: 1. item
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listItems.length === 0) {
        listStart = i;
        listType = "ol";
      }
      listItems.push(olMatch[1]);
      continue;
    }

    // Regular paragraph
    flushList();
    elements.push(
      <p key={i}>
        <InlineFormat text={trimmed} />
      </p>,
    );
  }

  flushList();

  return <div className="space-y-xs">{elements}</div>;
};
