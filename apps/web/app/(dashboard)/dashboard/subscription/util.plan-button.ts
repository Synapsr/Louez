/**
 * What a plan card's button does: nothing for the plan and interval the store is on
 * or one it cannot buy, a Stripe Checkout without a live subscription, and otherwise a
 * change of that subscription's plan, since a second Checkout would leave the first
 * subscription billing (plans-for-new-stores decision 5).
 */
export type PlanButtonAction = "none" | "checkout" | "change";

export const planButtonAction = (input: {
  readonly isFree: boolean;
  readonly isAvailable: boolean;
  readonly isExactCurrentPlan: boolean;
  readonly hasLiveSubscription: boolean;
}): PlanButtonAction => {
  if (input.isFree || !input.isAvailable || input.isExactCurrentPlan) return "none";
  return input.hasLiveSubscription ? "change" : "checkout";
};

/**
 * `?upgrade=<plan>` on the plan page opens that plan's confirmation at once: the limit
 * banners send there, one click from the price and Stripe's proration, one from paying.
 * Without a live subscription the plans open instead, Checkout waiting for the click.
 */
export const PLAN_UPGRADE_PARAM = "upgrade";

/** The plan page, opened on Ultra's confirmation (the only plan without limits). */
export const ULTRA_UPGRADE_HREF = `/dashboard/settings/subscription?${PLAN_UPGRADE_PARAM}=ultra`;
