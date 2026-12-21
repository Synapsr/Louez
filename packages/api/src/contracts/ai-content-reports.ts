import { z } from "zod";

import { apiError } from "../platform/errors";

/**
 * A member's report of content an AI made in the dashboard (Google Play's
 * AI-Generated Content policy, Apple's guideline 1.2): the person flags it
 * where they saw it, without leaving the app, and the team that runs the
 * instance reads it (services/ai-content-reports.ts).
 */

/** Where the content was shown. */
export const AI_CONTENT_SURFACES = [
  // An answer of the dashboard's assistant (the ⌘J chat, its page, its dock).
  "assistant_chat",
  // A product photo the AI enhanced or cut out, on its review.
  "product_photo",
  // An answer of the storefront advisor, tried from the dashboard.
  "advisor_test",
] as const;
export type AiContentSurface = (typeof AI_CONTENT_SURFACES)[number];

export const AI_CONTENT_REPORT_REASONS = ["offensive", "inaccurate", "other"] as const;
export type AiContentReportReason = (typeof AI_CONTENT_REPORT_REASONS)[number];

/** The longest snapshot of the content kept: the page cuts a longer answer to it. */
export const AI_CONTENT_SNAPSHOT_MAX_LENGTH = 4000;
export const AI_CONTENT_REPORT_COMMENT_MAX_LENGTH = 1000;
/** A conversation's or a message's id, as the page knows it. */
const REFERENCE_MAX_LENGTH = 64;

/** Reports a member may send per store and per hour: a person flagging a bad session, not a flood. */
export const AI_CONTENT_REPORT_RATE_LIMIT = { windowMs: 60 * 60_000, max: 10 } as const;

const reference = z.string().trim().min(1).max(REFERENCE_MAX_LENGTH).optional();

export const reportAiContentInput = z.object({
  surface: z.enum(AI_CONTENT_SURFACES),
  reason: z.enum(AI_CONTENT_REPORT_REASONS),
  /** What the person adds, if anything. */
  comment: z.string().trim().max(AI_CONTENT_REPORT_COMMENT_MAX_LENGTH).optional(),
  /** What the person saw: the answer's text, or the address of the generated photo. */
  content: z.string().trim().min(1).max(AI_CONTENT_SNAPSHOT_MAX_LENGTH),
  /** The assistant's conversation, when the page has one. */
  conversationId: reference,
  /** The reported answer or photo, by the id the page gave it. */
  messageId: reference,
});
export type ReportAiContentInput = z.infer<typeof reportAiContentInput>;

export const reportAiContentOutput = z.object({
  /** The report's id: the e-mail to the team quotes it. */
  reportId: z.string(),
});

/** What the team's channel (Discord) learns of a report: that it came in, never what it says. */
export interface AiContentReportNotice {
  reportId: string;
  store: { id: string; name: string; slug: string };
  surface: AiContentSurface;
  reason: AiContentReportReason;
  /** ISO 8601. */
  reportedAt: string;
}

/** The whole report, for the team's e-mail. */
export interface AiContentReportFacts extends AiContentReportNotice {
  userId: string;
  /** The reporter's address, for the team's answer; null when the session has none. */
  reporterEmail: string | null;
  content: string;
  comment: string | null;
  conversationId: string | null;
  messageId: string | null;
  /** The model that made the content, as the instance is configured; null when unknown. */
  model: string | null;
}

export const aiContentReportErrors = {
  tooMany: (retryAfterSeconds: number) =>
    apiError("TOO_MANY_REQUESTS", "AI_CONTENT_REPORT_LIMIT", {
      message: `Too many reports from this member on this store. Retry in ${retryAfterSeconds} seconds.`,
      i18nKey: "errors.tooManyRequests",
      retryable: true,
      details: { retryAfterSeconds },
    }),
} as const;
