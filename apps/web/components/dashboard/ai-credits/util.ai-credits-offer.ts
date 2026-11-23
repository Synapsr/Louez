/** A plan as the AI-credit surfaces sell it: its name and the credits it includes each month. */
export interface AiCreditsOffer {
  slug: string;
  name: string;
  monthlyCredits: number;
}

/**
 * The plan to suggest to a store for more AI credits: the first one, cheapest
 * first, that includes more monthly credits than the store's plan does now.
 * None for an unlimited allowance, or when no plan includes more — the
 * surfaces then say nothing about plans.
 */
export function nextAiCreditsOffer(
  currentMonthlyCredits: number | null,
  offers: readonly AiCreditsOffer[],
): AiCreditsOffer | null {
  if (currentMonthlyCredits === null) return null;
  return offers.find((offer) => offer.monthlyCredits > currentMonthlyCredits) ?? null;
}

/** Share of the month's included credits already used, 0 to 1. */
export function monthlyUsedShare(included: number, remaining: number): number {
  if (included <= 0) return 0;
  return Math.min(1, Math.max(0, (included - remaining) / included));
}
