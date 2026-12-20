"use client";

import { useQuery } from "@tanstack/react-query";

import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

/** The wallet as the page reads it, in credits. */
export interface AiCreditsBalanceSnapshot {
  /** Monthly remaining + prepaid; null when the month is unlimited. */
  totalCredits: number | null;
  /** null = unlimited, 0 = the plan includes none. */
  monthlyIncludedCredits: number | null;
  monthlyRemainingCredits: number | null;
  prepaidCredits: number;
}

/**
 * The balance the page was rendered with, replaced by the live read the
 * sidebar already makes: a recharge in another tab or a conversation billed
 * meanwhile shows without a reload. `hasUsedCredits` is null until the live
 * read answers.
 */
export const useLiveAiCreditsBalance = (
  rendered: AiCreditsBalanceSnapshot,
): { balance: AiCreditsBalanceSnapshot; hasUsedCredits: boolean | null } => {
  const { data } = useQuery(aiCreditsQueries.balance());
  if (!data?.enabled) return { balance: rendered, hasUsedCredits: null };
  return {
    balance: {
      totalCredits: data.totalCredits,
      monthlyIncludedCredits: data.monthlyIncludedCredits,
      monthlyRemainingCredits: data.monthlyRemainingCredits,
      prepaidCredits: data.prepaidCredits,
    },
    hasUsedCredits: data.hasUsedCredits,
  };
};
