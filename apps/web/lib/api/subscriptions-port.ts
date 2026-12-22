import { revalidatePath } from "next/cache";

import type { PlanChoice } from "@louez/api/contracts/subscriptions";
import { subscriptionErrors } from "@louez/api/contracts/subscriptions";
import type { ApiPorts } from "@louez/api/platform/ports";

import { env } from "@/env";
import { parseAffiliateReferral } from "@/lib/acquisition/klibon";
import { BILLING_SETTINGS_PATH } from "@/lib/billing/billing-routes";
import { getStorePlanCurrency } from "@/lib/billing/plan-pricing";
import { legacyBillingApplies } from "@/lib/billing/policy";
import { log } from "@/lib/evlog";
import { planCheckoutReturnUrls } from "@/lib/stripe/plan-checkout-urls";
import {
  type SubscriptionPlanRefusal,
  SubscriptionPlanError,
  cancelSubscription,
  changeSubscriptionPlan,
  createCustomerPortalSession,
  createSubscriptionCheckoutSession,
  getPlatformCustomerId,
  keepCurrentPlan,
  previewSubscriptionPlanChange,
  reactivateSubscription,
  switchToPayAsYouGo,
} from "@/lib/stripe/subscriptions";

type SubscriptionsPort = NonNullable<ApiPorts["subscriptions"]>;
type SubscribingStore = Parameters<SubscriptionsPort["openPlanCheckout"]>[0];

const revalidatePlanPage = () => revalidatePath("/dashboard/settings/subscription");

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * What the owner reads when Stripe could not charge a plan change's difference: the plan
 * has not changed, and each message says what to do. Any other refusal is `unsupported`.
 */
const PLAN_PAYMENT_ERRORS: Partial<
  Record<SubscriptionPlanRefusal, () => ReturnType<typeof subscriptionErrors.unsupported>>
> = {
  payment_failed: subscriptionErrors.paymentFailed,
  payment_confirmation_required: subscriptionErrors.paymentConfirmationRequired,
  no_payment_method: subscriptionErrors.noPaymentMethod,
};

/**
 * The plan's Stripe Checkout for the store, in the store's own currency when its plans
 * have prices in it, EUR otherwise (getStorePlanCurrency), with its trial and coupon, and
 * the Klibon affiliate code the browser read (readAffiliateReferral) when it has Klibon's
 * shape.
 */
const openPlanCheckout = async (
  store: SubscribingStore,
  { planSlug, interval, offerVersion }: PlanChoice,
  affiliateReferral: string | null,
) =>
  createSubscriptionCheckoutSession({
    storeId: store.id,
    planSlug,
    interval,
    offerVersion,
    currency: await getStorePlanCurrency(store.settings?.currency),
    trialDays: store.trialDays ?? 0,
    stripeCouponId: store.stripeCouponId ?? undefined,
    ...planCheckoutReturnUrls(env.NEXT_PUBLIC_APP_URL),
    affiliateReferral: parseAffiliateReferral(affiliateReferral),
  });

/**
 * The store's Louez subscription, for the dashboard's plan pages (packages/api
 * `ApiPorts.subscriptions`): lib/stripe/subscriptions.ts, its refusals as the API's errors,
 * and the plan page revalidated. An unexpected failure is thrown as it is.
 */
export const subscriptionsPort = {
  openPlanCheckout: async (store, choice, affiliateReferral) => {
    try {
      return await openPlanCheckout(store, choice, affiliateReferral);
    } catch (error) {
      // A live subscription changes plan in place (changePlan).
      if (error instanceof SubscriptionPlanError) {
        throw error.reason === "offer_changed"
          ? subscriptionErrors.offerChanged()
          : subscriptionErrors.unsupported();
      }
      if (choice.offerVersion !== undefined) {
        log.error("billing", "Could not open Checkout for the current plan offer");
        throw subscriptionErrors.unsupported();
      }
      log.error("billing", `plan checkout of store ${store.id} failed: ${messageOf(error)}`);
      throw error;
    }
  },

  // `checkout` when the row holds no live subscription, or Stripe had ended it: confirming
  // then opens the plan's Checkout (changePlan).
  previewPlanChange: async (storeId, { planSlug, interval, currency }) => {
    try {
      const preview = await previewSubscriptionPlanChange(storeId, planSlug, interval, currency);
      if (preview.kind === "subscription_ended") {
        revalidatePlanPage();
        return { kind: "checkout" };
      }
      return preview;
    } catch (error) {
      if (error instanceof SubscriptionPlanError) throw subscriptionErrors.unsupported();
      log.error("billing", `plan change preview of store ${storeId} failed: ${messageOf(error)}`);
      throw error;
    }
  },

  // At once, or at the end of the paid period for a change that would leave a credit. When
  // the row holds no live subscription, such as after the dialog's preview found it ended in
  // Stripe, the store is on pay-as-you-go and gets the plan's Checkout instead.
  changePlan: async (store, change, affiliateReferral) => {
    try {
      const { planSlug, interval, currency } = change;
      const outcome = await changeSubscriptionPlan(store.id, planSlug, interval, currency);
      revalidatePlanPage();
      if (outcome.kind === "subscription_ended") {
        const { url } = await openPlanCheckout(store, { planSlug, interval }, affiliateReferral);
        return { url };
      }
      return { success: true };
    } catch (error) {
      if (error instanceof SubscriptionPlanError) {
        throw (PLAN_PAYMENT_ERRORS[error.reason] ?? subscriptionErrors.unsupported)();
      }
      log.error("billing", `plan change of store ${store.id} failed: ${messageOf(error)}`);
      throw error;
    }
  },

  // Refused when no change waits any more, as on a page loaded before the new plan started.
  keepCurrentPlan: async (storeId) => {
    try {
      await keepCurrentPlan(storeId);
    } catch (error) {
      if (error instanceof SubscriptionPlanError && error.reason === "no_pending_plan_change") {
        throw subscriptionErrors.changeNoLongerPending();
      }
      log.error("billing", `keeping the plan of store ${storeId} failed: ${messageOf(error)}`);
      throw error;
    }
    revalidatePlanPage();
  },

  openCustomerPortal: createCustomerPortalSession,

  // A pay-as-you-go store may not have a Stripe customer yet (its mode is toggled by an
  // admin, not via checkout), so one is ensured first. A store the billing service bills
  // adds its card on the billing pages instead (louez-billing docs/api, Q39).
  openBillingPortal: async (storeId) => {
    // Refuses with platform billing off, and never creates a customer for a store the
    // billing service bills.
    await getPlatformCustomerId(storeId);
    if (!(await legacyBillingApplies(storeId, new Date()))) return { url: BILLING_SETTINGS_PATH };
    return createCustomerPortalSession(storeId);
  },

  cancel: async (storeId) => {
    await cancelSubscription(storeId);
    revalidatePlanPage();
  },

  switchToPayAsYouGo: async (storeId) => {
    const switched = await switchToPayAsYouGo(storeId);
    revalidatePlanPage();
    return switched;
  },

  reactivate: async (storeId) => {
    await reactivateSubscription(storeId);
    revalidatePlanPage();
  },
} satisfies SubscriptionsPort;
