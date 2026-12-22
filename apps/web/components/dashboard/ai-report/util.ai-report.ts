import type { UIMessage } from "@ai-sdk/react";

import {
  AI_CONTENT_SNAPSHOT_MAX_LENGTH,
  type AiContentReportReason,
  type AiContentSurface,
  type ReportAiContentInput,
} from "@louez/api/contracts/ai-content-reports";

/** What a report is about: where it was shown, what it said, and its ids when the page has them. */
export interface AiReportTarget {
  surface: AiContentSurface;
  /** The answer's text, or the generated photo's address. */
  content: string;
  conversationId?: string | null;
  messageId?: string | null;
}

/** The answer's text, as the person read it: its text parts, one after the other. */
export const reportableTextOf = (parts: UIMessage["parts"]): string =>
  parts
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n")
    .trim();

/**
 * What a report of an AI answer quotes, once the answer is written: null
 * while it streams (it is not what the person will read yet), and for an
 * answer with no text (a tool's work alone).
 */
export const reportableAnswerOf = (
  parts: UIMessage["parts"],
  { streaming }: { streaming: boolean },
): string | null => (streaming ? null : reportableTextOf(parts) || null);

/** The snapshot sent: the content's start, when an answer is longer than the report keeps. */
export const reportSnapshotOf = (content: string): string => {
  const text = content.trim();
  if (text.length <= AI_CONTENT_SNAPSHOT_MAX_LENGTH) return text;
  return `${text.slice(0, AI_CONTENT_SNAPSHOT_MAX_LENGTH - 1)}…`;
};

/** The procedure's input for a report of `target` with the person's reason and comment. */
export const reportInputOf = (
  target: AiReportTarget,
  values: { reason: AiContentReportReason; comment: string },
): ReportAiContentInput => {
  const comment = values.comment.trim();
  return {
    surface: target.surface,
    reason: values.reason,
    content: reportSnapshotOf(target.content),
    ...(comment ? { comment } : {}),
    ...(target.conversationId ? { conversationId: target.conversationId } : {}),
    ...(target.messageId ? { messageId: target.messageId } : {}),
  };
};
