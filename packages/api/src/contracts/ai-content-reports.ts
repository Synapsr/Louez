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
  // A product photo the AI enhanced or cut out: on its review, on the
  // product's photos, in the photo's versions.
  "product_photo",
  // An answer of the storefront advisor, tried from the dashboard.
  "advisor_test",
  // A conversation the storefront advisor or the phone agent had with a
  // customer, read in the dashboard: one of its answers, or its summary.
  "advisor_conversation",
] as const;
export type AiContentSurface = (typeof AI_CONTENT_SURFACES)[number];

/**
 * What made the reported content, as far as its model goes: the surface, and
 * for a photo the operation that made it, for a conversation its channel
 * (null when the conversation is not one of the store's).
 */
export type AiContentOrigin =
  | { surface: "assistant_chat" | "advisor_test" }
  | { surface: "product_photo"; operation: "enhance" | "remove-background" }
  | { surface: "advisor_conversation"; channel: "web" | "phone" | null };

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
  /**
   * What the person saw: the answer's text, or the generated photo's address
   * (its URL or storage key), which must be an AI photo of the store's
   * products: the server checks it and links it itself.
   */
  content: z.string().trim().min(1).max(AI_CONTENT_SNAPSHOT_MAX_LENGTH),
  /** The conversation (the assistant's, or the advisor's with a customer), when the page has one. */
  conversationId: reference,
  /** The reported answer, by its stored id. */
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
  /** The answer's text; for a photo, its storage key (the e-mail links it). */
  content: string;
  comment: string | null;
  /**
   * The stored conversation and answer the report names, once the server
   * found them in the store (the assistant's: also the reporter's own); null
   * when the page gave none, or ids that are not there.
   */
  conversationId: string | null;
  messageId: string | null;
  /** The model that made the content, as the instance is configured; null when unknown. */
  model: string | null;
}

/** An AI photo's storage key ends so: `-ai` enhanced, `-bg` its background removed. */
const AI_PHOTO_KEY = /^[A-Za-z0-9_-]+\/products\/[A-Za-z0-9_-]+-(ai|bg)\.webp$/;

/**
 * The operation that made an AI photo of the store's products, read from its
 * storage key; null when the key is not one (another store's, an upload).
 */
export function aiPhotoOperationOf(
  storeId: string,
  key: string,
): "enhance" | "remove-background" | null {
  if (!key.startsWith(`${storeId}/products/`)) return null;
  const match = AI_PHOTO_KEY.exec(key);
  if (!match) return null;
  return match[1] === "ai" ? "enhance" : "remove-background";
}

export const aiContentReportErrors = {
  notAnAiPhoto: () =>
    apiError("BAD_REQUEST", "AI_CONTENT_REPORT_INVALID_PHOTO", {
      message: "The reported photo is not an AI photo of this store's products.",
      i18nKey: "errors.invalidData",
    }),
  tooMany: (retryAfterSeconds: number) =>
    apiError("TOO_MANY_REQUESTS", "AI_CONTENT_REPORT_LIMIT", {
      message: `Too many reports from this member on this store. Retry in ${retryAfterSeconds} seconds.`,
      i18nKey: "errors.tooManyRequests",
      retryable: true,
      details: { retryAfterSeconds },
    }),
} as const;
