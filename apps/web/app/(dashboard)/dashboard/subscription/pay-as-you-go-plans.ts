import type { PlanFeatures } from "@louez/types";

import { getPlanPagePricing } from "@/lib/billing/plan-pricing";
import type { Currency } from "@/lib/plans.shared";
import { areAiCreditsEnabled, getPlans } from "@/lib/plans";

/** A paid plan as the pay-as-you-go page offers it: its monthly price and its limits. */
export interface PayAsYouGoPlanOffer {
  slug: string;
  name: string;
  /** The monthly and yearly amounts in `currency`, or null when the plan has no price in it. */
  monthly: number | null;
  yearly: number | null;
  description: string;
  /** The limits and features shown on the plan card. */
  features: PlanFeatures;
}

/**
 * The paid plans a pay-as-you-go store can move to, priced in the store's currency
 * (it has no live subscription whose currency would win).
 */
export async function getPayAsYouGoPlanOffers(
  storeCurrency: string,
): Promise<{ currency: Currency; plans: PayAsYouGoPlanOffer[]; aiCreditsEnabled: boolean }> {
  const pricing = await getPlanPagePricing({ storeCurrency, liveCurrency: null });
  const plans = getPlans()
    .filter((plan) => plan.price > 0)
    .map((plan) => ({
      slug: plan.slug,
      name: plan.name,
      monthly: pricing.amounts[plan.slug]?.monthly ?? null,
      yearly: pricing.amounts[plan.slug]?.yearly ?? null,
      description: plan.description,
      features: plan.features,
    }));
  return { currency: pricing.currency, plans, aiCreditsEnabled: areAiCreditsEnabled() };
}
