import {
  aiAdvisorConversations,
  aiAdvisorMessages,
  aiChatMessages,
  aiChats,
  apiEffects,
  apiRateLimits,
  db,
  type Transaction,
} from "@louez/db";
import { getStorageRelativePath } from "@louez/validations";
import { and, eq, like, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  AI_CONTENT_REPORT_RATE_LIMIT,
  aiContentReportErrors,
  aiPhotoOperationOf,
  type AiContentOrigin,
  type AiContentReportNotice,
  type AiContentSurface,
  type ReportAiContentInput,
} from "../contracts/ai-content-reports";
import { enqueueEffects } from "../platform/effects";
import { recordOperationTarget } from "../platform/operations";
import type { ApiPorts } from "../platform/ports";
import { consumeRateLimit } from "../platform/rate-limit";

/** Who reports, from the procedure's context. */
export interface AiContentReporter {
  store: { id: string; name: string; slug: string };
  userId: string;
  email: string | null;
}

/** The rate limit's counter: one per member and store. */
export const aiContentReportRateLimitKey = (storeId: string, userId: string) =>
  `ai-content-report:${storeId}:${userId}`;

/**
 * Forgets a member's reports when their account is deleted, whichever store
 * they reported on: the e-mail rows not sent yet, which still quote what they
 * saw and wrote and give their address (a sent one keeps none), and their
 * rate-limit counters. The Discord rows name no one and stay.
 */
export async function forgetAiContentReporter(tx: Transaction, userId: string): Promise<void> {
  await tx
    .delete(apiEffects)
    .where(
      and(
        eq(apiEffects.type, "ai.contentReport"),
        sql`JSON_UNQUOTE(JSON_EXTRACT(${apiEffects.payload}, '$.report.userId')) = ${userId}`,
      ),
    );
  // `_` and `%` match any character in LIKE: the id's own are escaped.
  const escaped = userId.replace(/[\\%_]/g, "\\$&");
  await tx
    .delete(apiRateLimits)
    .where(like(apiRateLimits.key, `${aiContentReportRateLimitKey("%", "")}${escaped}`));
}

/**
 * Records a member's report of AI-generated content and sends it to the team
 * that runs the instance, through the outbox (`ai.contentReport`): the
 * report's e-mail, and a line in the team's channel that only says one came
 * in. The rows hold the report until it is delivered, are retried while the
 * e-mail fails, and the write's operation row (`api_operations`) keeps who
 * reported, where and when, with the report's id as its target. Once the
 * e-mail went out, its row keeps no word of the report (`effects.ts`).
 *
 * What the page says is checked against the store, never trusted: a photo
 * must be an AI photo of its products (the e-mail links it from its storage
 * key), and a conversation or answer is named only when it is the store's
 * (the assistant's: the reporter's own).
 *
 * No table of its own: the team reads reports in its support mailbox, where
 * it already answers members; the app's sender logs each one (Evlog), by its
 * facts only.
 */
export async function reportAiContent(
  reporter: AiContentReporter,
  input: ReportAiContentInput,
  ports: Pick<ApiPorts, "dispatchEffects" | "aiModel">,
): Promise<{ reportId: string }> {
  const photo =
    input.surface === "product_photo" ? aiPhotoOf(reporter.store.id, input.content) : null;
  if (input.surface === "product_photo" && !photo) throw aiContentReportErrors.notAnAiPhoto();

  const limit = await consumeRateLimit(
    aiContentReportRateLimitKey(reporter.store.id, reporter.userId),
    AI_CONTENT_REPORT_RATE_LIMIT,
  );
  if (!limit.allowed) throw aiContentReportErrors.tooMany(limit.retryAfterSeconds);

  const references = await storedReferences(reporter, input);
  const origin = originOf(input.surface, photo, references.channel);

  const notice: AiContentReportNotice = {
    reportId: nanoid(),
    store: reporter.store,
    surface: input.surface,
    reason: input.reason,
    reportedAt: new Date().toISOString(),
  };
  const effectIds = await db.transaction(async (tx) => {
    await recordOperationTarget(tx, notice.reportId);
    return enqueueEffects(tx, reporter.store.id, [
      {
        type: "ai.contentReport",
        payload: {
          channel: "email",
          report: {
            ...notice,
            userId: reporter.userId,
            reporterEmail: reporter.email,
            content: photo ? photo.key : input.content,
            comment: input.comment || null,
            conversationId: references.conversationId,
            messageId: references.messageId,
            model: (origin && ports.aiModel?.(origin)) ?? null,
          },
        },
      },
      { type: "ai.contentReport", payload: { channel: "discord", report: notice } },
    ]);
  });
  ports.dispatchEffects(effectIds);
  return { reportId: notice.reportId };
}

interface AiPhoto {
  key: string;
  operation: "enhance" | "remove-background";
}

/** What made the content, for its model; null for a photo that is not an AI one. */
function originOf(
  surface: AiContentSurface,
  photo: AiPhoto | null,
  channel: StoredReferences["channel"],
): AiContentOrigin | null {
  switch (surface) {
    case "assistant_chat":
    case "advisor_test":
      return { surface };
    case "product_photo":
      return photo && { surface, operation: photo.operation };
    case "advisor_conversation":
      return { surface, channel };
  }
}

/**
 * The storage key of a reported photo, when it is an AI photo of the store's
 * products: its address is the key itself, or a URL of the bucket (or of the
 * app's `/files`) that leads to it. Null otherwise.
 */
function aiPhotoOf(storeId: string, address: string): AiPhoto | null {
  const key =
    address.includes("://") || address.startsWith("/") ? getStorageRelativePath(address) : address;
  if (!key) return null;
  const operation = aiPhotoOperationOf(storeId, key);
  return operation ? { key, operation } : null;
}

interface StoredReferences {
  conversationId: string | null;
  messageId: string | null;
  /** The advisor conversation's channel; null for any other. */
  channel: "web" | "phone" | null;
}

const NO_REFERENCES: StoredReferences = { conversationId: null, messageId: null, channel: null };

/**
 * The conversation and answer the page names, as they are stored for the
 * store: the assistant's chat must be the reporter's own, an answer must be
 * the AI's in that conversation. What is not there is dropped. The advisor's
 * test is stored nowhere: it names nothing.
 */
async function storedReferences(
  reporter: AiContentReporter,
  input: ReportAiContentInput,
): Promise<StoredReferences> {
  const { conversationId, messageId } = input;
  if (!conversationId) return NO_REFERENCES;

  if (input.surface === "assistant_chat") {
    const [chat] = await db
      .select({ id: aiChats.id })
      .from(aiChats)
      .where(
        and(
          eq(aiChats.id, conversationId),
          eq(aiChats.storeId, reporter.store.id),
          eq(aiChats.userId, reporter.userId),
        ),
      )
      .limit(1);
    if (!chat) return NO_REFERENCES;
    const [message] = messageId
      ? await db
          .select({ id: aiChatMessages.id })
          .from(aiChatMessages)
          .where(
            and(
              eq(aiChatMessages.id, messageId),
              eq(aiChatMessages.chatId, chat.id),
              eq(aiChatMessages.role, "assistant"),
            ),
          )
          .limit(1)
      : [];
    return { conversationId: chat.id, messageId: message?.id ?? null, channel: null };
  }

  if (input.surface === "advisor_conversation") {
    const [conversation] = await db
      .select({ id: aiAdvisorConversations.id, channel: aiAdvisorConversations.channel })
      .from(aiAdvisorConversations)
      .where(
        and(
          eq(aiAdvisorConversations.id, conversationId),
          eq(aiAdvisorConversations.storeId, reporter.store.id),
        ),
      )
      .limit(1);
    if (!conversation) return NO_REFERENCES;
    const [message] = messageId
      ? await db
          .select({ id: aiAdvisorMessages.id })
          .from(aiAdvisorMessages)
          .where(
            and(
              eq(aiAdvisorMessages.id, messageId),
              eq(aiAdvisorMessages.conversationId, conversation.id),
              eq(aiAdvisorMessages.storeId, reporter.store.id),
              eq(aiAdvisorMessages.role, "assistant"),
            ),
          )
          .limit(1)
      : [];
    return {
      conversationId: conversation.id,
      messageId: message?.id ?? null,
      channel: conversation.channel,
    };
  }

  return NO_REFERENCES;
}
