import type { stores } from "@louez/db";

import type {
  ChangePlanAnswer,
  PlanChange,
  PlanChangePreviewAnswer,
  PlanChoice,
  SwitchToPayAsYouGoAnswer,
} from "../../contracts/subscriptions";

/** What a plan's Checkout reads of the store's row: its currency, its trial, its coupon. */
export type SubscribingStore = Pick<
  typeof stores.$inferSelect,
  "id" | "settings" | "trialDays" | "stripeCouponId"
>;

/**
 * The store's Louez subscription, owned by the app with its plans and the platform's Stripe
 * account (apps/web lib/api/subscriptions-port.ts). Each refusal is one of
 * `subscriptionErrors`; anything else thrown is unexpected.
 */
export interface SubscriptionsPort {
  /** The plan's Stripe Checkout. */
  openPlanCheckout: (
    store: SubscribingStore,
    choice: PlanChoice,
    affiliateReferral: string | null,
  ) => Promise<{ url: string | null }>;
  /** What a change of the live subscription's plan would do, as Stripe previews it. */
  previewPlanChange: (storeId: string, change: PlanChange) => Promise<PlanChangePreviewAnswer>;
  /** Changes the live subscription's plan, or opens the plan's Checkout when none is left. */
  changePlan: (
    store: SubscribingStore,
    change: PlanChange,
    affiliateReferral: string | null,
  ) => Promise<ChangePlanAnswer>;
  /** Drops the plan change that waits for the end of the paid period. */
  keepCurrentPlan: (storeId: string) => Promise<void>;
  /** Stripe's portal of the store's customer: its invoices and its card. */
  openCustomerPortal: (storeId: string) => Promise<{ url: string | null }>;
  /** The same for a pay-as-you-go store, which may have no customer yet. */
  openBillingPortal: (storeId: string) => Promise<{ url: string | null }>;
  /** Ends the subscription at the end of its paid period. */
  cancel: (storeId: string) => Promise<void>;
  /** Pay-as-you-go now, or at the end of the paid period on a plan. */
  switchToPayAsYouGo: (storeId: string) => Promise<SwitchToPayAsYouGoAnswer>;
  /** Lifts the end, or the switch to pay-as-you-go, the owner scheduled. */
  reactivate: (storeId: string) => Promise<void>;
}
