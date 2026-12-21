import { db } from "@louez/db";
import { nanoid } from "nanoid";

import {
  AI_CONTENT_REPORT_RATE_LIMIT,
  aiContentReportErrors,
  type AiContentReportNotice,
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
 * Records a member's report of AI-generated content and sends it to the team
 * that runs the instance, through the outbox (`ai.contentReport`): the
 * report's e-mail, and a line in the team's channel that only says one came
 * in. The rows hold the report until it is delivered, are retried while the
 * e-mail fails, and the write's operation row (`api_operations`) keeps who
 * reported, where and when, with the report's id as its target.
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
  const limit = await consumeRateLimit(
    aiContentReportRateLimitKey(reporter.store.id, reporter.userId),
    AI_CONTENT_REPORT_RATE_LIMIT,
  );
  if (!limit.allowed) throw aiContentReportErrors.tooMany(limit.retryAfterSeconds);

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
            content: input.content,
            comment: input.comment || null,
            conversationId: input.conversationId ?? null,
            messageId: input.messageId ?? null,
            model: ports.aiModel?.(input.surface) ?? null,
          },
        },
      },
      { type: "ai.contentReport", payload: { channel: "discord", report: notice } },
    ]);
  });
  ports.dispatchEffects(effectIds);
  return { reportId: notice.reportId };
}
