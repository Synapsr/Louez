import { and, eq, gte, sql } from "drizzle-orm";

import { aiCreditDebits, db } from "@louez/db";

import type { AiCreditsSpendByUse } from "@/components/dashboard/ai-credits/util.ai-credits-recap";
import { microToCredits } from "@/lib/ai/advisor/credits";

/**
 * This month's billed credits per use, over the same debits as
 * `getAiCreditUsageSummary` (billed since the 1st): advisor conversations are
 * text usage, calls are usage with billed audio. A read only.
 */
export async function getMonthSpendByUse(storeId: string): Promise<AiCreditsSpendByUse> {
  const now = new Date();
  const sumWhen = (condition: ReturnType<typeof sql>) =>
    sql<number>`COALESCE(SUM(CASE WHEN ${condition} THEN ${aiCreditDebits.debitedMicro} ELSE 0 END), 0)`.mapWith(
      Number,
    );

  const [row] = await db
    .select({
      conversations: sumWhen(
        sql`${aiCreditDebits.kind} = 'usage' AND ${aiCreditDebits.audioSeconds} = 0`,
      ),
      calls: sumWhen(sql`${aiCreditDebits.kind} = 'usage' AND ${aiCreditDebits.audioSeconds} > 0`),
      numberRental: sumWhen(sql`${aiCreditDebits.kind} = 'number_rental'`),
      photos: sumWhen(sql`${aiCreditDebits.kind} = 'image_enhancement'`),
    })
    .from(aiCreditDebits)
    .where(
      and(
        eq(aiCreditDebits.storeId, storeId),
        gte(aiCreditDebits.debitedMicro, 1),
        gte(aiCreditDebits.createdAt, new Date(now.getFullYear(), now.getMonth(), 1)),
      ),
    );

  return {
    conversations: microToCredits(row?.conversations ?? 0),
    calls: microToCredits(row?.calls ?? 0),
    numberRental: microToCredits(row?.numberRental ?? 0),
    photos: microToCredits(row?.photos ?? 0),
  };
}
