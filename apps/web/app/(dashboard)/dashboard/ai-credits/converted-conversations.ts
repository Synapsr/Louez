import { and, eq, gte, isNotNull, sql } from "drizzle-orm";

import { aiAdvisorConversations, aiCreditDebits, db } from "@louez/db";

/**
 * Of the conversations this month's recap counts (billed advisor
 * conversations since the 1st, as `getAiCreditUsageSummary` counts them), the
 * ones that ended in a reservation: the checkout links the reservation to its
 * conversation. A read only.
 */
export async function getMonthConvertedConversations(storeId: string): Promise<number> {
  const now = new Date();
  const [row] = await db
    .select({
      count: sql<number>`COUNT(DISTINCT ${aiCreditDebits.conversationId})`.mapWith(Number),
    })
    .from(aiCreditDebits)
    .innerJoin(aiAdvisorConversations, eq(aiAdvisorConversations.id, aiCreditDebits.conversationId))
    .where(
      and(
        eq(aiCreditDebits.storeId, storeId),
        eq(aiCreditDebits.kind, "usage"),
        eq(aiCreditDebits.audioSeconds, 0),
        gte(aiCreditDebits.debitedMicro, 1),
        gte(aiCreditDebits.createdAt, new Date(now.getFullYear(), now.getMonth(), 1)),
        isNotNull(aiAdvisorConversations.reservationId),
      ),
    );
  return row?.count ?? 0;
}
