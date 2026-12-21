'use server'

import { refuseOnDemoStore } from "@/lib/demo/refuse-on-demo-store";
import { refuseInNativeApp } from "@/lib/native/purchase-guard.server";

import { z } from 'zod'

import { parseAffiliateReferral } from '@/lib/acquisition/klibon'
import { planCheckoutReturnUrls } from '@/lib/stripe/plan-checkout-urls'
import { getCurrentStore, hasPermission } from '@/lib/store-context'
import { BILLING_SETTINGS_PATH } from '@/lib/billing/billing-routes'
import { log } from '@/lib/evlog'
import { legacyBillingApplies } from '@/lib/billing/policy'
import {
  SubscriptionPlanError,
  type SubscriptionPlanRefusal,
  createSubscriptionCheckoutSession,
  createCustomerPortalSession,
  cancelSubscription as cancelSub,
  changeSubscriptionPlan as changePlanInPlace,
  getPlatformCustomerId,
  keepCurrentPlan as keepPlan,
  previewSubscriptionPlanChange,
  reactivateSubscription as reactivateSub,
  switchToPayAsYouGo as switchToPayg,
} from '@/lib/stripe/subscriptions'
import { revalidatePath } from 'next/cache'
import { getStorePlanCurrency } from '@/lib/billing/plan-pricing'
import type { PlanChangePreviewAnswer } from './util.plan-change-preview'
import { env } from '@/env'

const planChangeSchema = z.object({
  planSlug: z.string().min(1).max(50),
  interval: z.enum(['monthly', 'yearly']),
  /** The live subscription's currency, which Stripe cannot change (planChangeTarget). */
  currency: z.string().regex(/^[a-z]{3}$/),
})

const planChoiceSchema = planChangeSchema.pick({ planSlug: true, interval: true }).extend({
  offerVersion: z.int().min(1).max(4_294_967_295).optional(),
})
type PlanChoice = z.infer<typeof planChoiceSchema>

type CurrentStore = NonNullable<Awaited<ReturnType<typeof getCurrentStore>>>

/**
 * What the owner reads when Stripe could not charge a plan change's difference: the plan
 * has not changed, and each message says what to do. Any other refusal answers
 * `errors.unsupportedOperation`.
 */
const PLAN_PAYMENT_ERRORS: Partial<Record<SubscriptionPlanRefusal, string>> = {
  payment_failed: 'errors.planPaymentFailed',
  payment_confirmation_required: 'errors.planPaymentConfirmationRequired',
  no_payment_method: 'errors.planNoPaymentMethod',
}

/**
 * The plan's Stripe Checkout for the store, in the store's own currency when its plans
 * have prices in it, EUR otherwise (getStorePlanCurrency), with its trial and coupon, and
 * the Klibon affiliate code the browser read (readAffiliateReferral) when it has Klibon's
 * shape.
 */
async function openPlanCheckout(
  store: CurrentStore,
  { planSlug, interval, offerVersion }: PlanChoice,
  affiliateReferral: string | null,
) {
  return createSubscriptionCheckoutSession({
    storeId: store.id,
    planSlug,
    interval,
    offerVersion,
    currency: await getStorePlanCurrency(store.settings?.currency),
    trialDays: store.trialDays ?? 0,
    stripeCouponId: store.stripeCouponId ?? undefined,
    ...planCheckoutReturnUrls(env.NEXT_PUBLIC_APP_URL),
    affiliateReferral: parseAffiliateReferral(affiliateReferral),
  })
}

export async function createCheckoutSession({
  planSlug,
  interval,
  offerVersion,
  affiliateReferral = null,
}: PlanChoice & { affiliateReferral?: string | null }) {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, url: null };
  // Never inside the Louez app (lib/native/purchases.ts).
  const nativeRefusal = await refuseInNativeApp();
  if (nativeRefusal) return { ...nativeRefusal, url: null };
  const store = await getCurrentStore()
  if (!store) {
    return { error: 'not_authenticated', url: null }
  }

  if (!hasPermission(store.role, 'manage_settings')) {
    return { error: 'errors.permissionDenied', url: null }
  }

  const choice = planChoiceSchema.safeParse({ planSlug, interval, offerVersion })
  if (!choice.success) return { error: 'errors.invalidData', url: null }
  try {
    return await openPlanCheckout(store, choice.data, affiliateReferral)
  } catch (error) {
    // A live subscription changes plan in place (changeSubscriptionPlan).
    if (error instanceof SubscriptionPlanError) {
      return {
        error: error.reason === 'offer_changed' ? 'offer_changed' : 'errors.unsupportedOperation',
        url: null,
      }
    }
    if (offerVersion !== undefined) {
      log.error('billing', 'Could not open Checkout for the current plan offer')
      return { error: 'errors.unsupportedOperation', url: null }
    }
    console.error('Error creating checkout session:', error)
    const errorMessage =
      error instanceof Error ? error.message : 'Failed to create checkout session'
    return { error: errorMessage, url: null }
  }
}

/**
 * What the change dialog says before the owner confirms (previewSubscriptionPlanChange):
 * the amount Stripe charges now, or the day the new plan starts. `checkout` when the row
 * holds no live subscription, or Stripe had ended it: confirming then opens the plan's
 * Checkout (changeSubscriptionPlan).
 */
export async function previewPlanChange(
  input: z.infer<typeof planChangeSchema>,
): Promise<PlanChangePreviewAnswer> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore()
  if (!store) {
    return { error: 'not_authenticated' }
  }

  if (!hasPermission(store.role, 'manage_settings')) {
    return { error: 'errors.permissionDenied' }
  }

  const parsed = planChangeSchema.safeParse(input)
  if (!parsed.success) {
    return { error: 'errors.invalidData' }
  }

  try {
    const { planSlug, interval, currency } = parsed.data
    const preview = await previewSubscriptionPlanChange(store.id, planSlug, interval, currency)
    if (preview.kind === 'subscription_ended') {
      revalidatePath('/dashboard/settings/subscription')
      return { kind: 'checkout' }
    }
    return preview
  } catch (error) {
    if (error instanceof SubscriptionPlanError) {
      return { error: 'errors.unsupportedOperation' }
    }
    log.error(
      'billing',
      `plan change preview of store ${store.id} failed: ${error instanceof Error ? error.message : String(error)}`,
    )
    return { error: 'errors.generic' }
  }
}

/**
 * Moves the store's live plan subscription to another plan or interval, on the same
 * Stripe subscription, with the checkout's permission checks: at once, or at the end of
 * the paid period for a change that would leave a credit. When the row holds no live
 * subscription, such as after the dialog's preview found it ended in Stripe, the store
 * is on pay-as-you-go and gets the plan's Checkout instead: the page follows `url`.
 */
export async function changeSubscriptionPlan(
  input: z.infer<typeof planChangeSchema>,
  affiliateReferral: string | null = null,
): Promise<{ success: true } | { url: string | null } | { error: string }> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  // Never inside the Louez app (lib/native/purchases.ts).
  const nativeRefusal = await refuseInNativeApp();
  if (nativeRefusal) return nativeRefusal;
  const store = await getCurrentStore()
  if (!store) {
    return { error: 'not_authenticated' }
  }

  if (!hasPermission(store.role, 'manage_settings')) {
    return { error: 'errors.permissionDenied' }
  }

  const parsed = planChangeSchema.safeParse(input)
  if (!parsed.success) {
    return { error: 'errors.invalidData' }
  }

  try {
    const { planSlug, interval, currency } = parsed.data
    const outcome = await changePlanInPlace(store.id, planSlug, interval, currency)
    revalidatePath('/dashboard/settings/subscription')
    if (outcome.kind === 'subscription_ended') {
      return { url: (await openPlanCheckout(store, parsed.data, affiliateReferral)).url }
    }
    return { success: true }
  } catch (error) {
    if (error instanceof SubscriptionPlanError) {
      return { error: PLAN_PAYMENT_ERRORS[error.reason] ?? 'errors.unsupportedOperation' }
    }
    log.error(
      'billing',
      `plan change of store ${store.id} failed: ${error instanceof Error ? error.message : String(error)}`,
    )
    return { error: 'errors.generic' }
  }
}

/**
 * Keeps the store's plan: drops the plan change that waits for the end of the paid
 * period. `errors.planChangeNoLongerPending` when none waits any more, as on a page
 * loaded before the new plan started.
 */
export async function keepCurrentPlan(): Promise<{ success: true } | { error: string }> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore()
  if (!store) {
    return { error: 'not_authenticated' }
  }

  if (!hasPermission(store.role, 'manage_settings')) {
    return { error: 'errors.permissionDenied' }
  }

  try {
    await keepPlan(store.id)
    revalidatePath('/dashboard/settings/subscription')
    return { success: true }
  } catch (error) {
    if (error instanceof SubscriptionPlanError && error.reason === 'no_pending_plan_change') {
      return { error: 'errors.planChangeNoLongerPending' }
    }
    log.error(
      'billing',
      `keeping the plan of store ${store.id} failed: ${error instanceof Error ? error.message : String(error)}`,
    )
    return { error: 'errors.generic' }
  }
}

export async function openCustomerPortal() {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, url: null };
  // Never inside the Louez app (lib/native/purchases.ts).
  const nativeRefusal = await refuseInNativeApp();
  if (nativeRefusal) return { ...nativeRefusal, url: null };
  const store = await getCurrentStore()
  if (!store) throw new Error('Unauthorized')

  if (!hasPermission(store.role, 'manage_settings')) {
    throw new Error('errors.permissionDenied')
  }

  return createCustomerPortalSession(store.id)
}

/**
 * Open the Stripe billing portal for a pay-as-you-go store. Unlike subscriptions,
 * a PAYG store may not have a Stripe customer yet (mode is toggled by an admin, not
 * via checkout), so we ensure one exists first. The portal lets the owner add a
 * payment method and view/pay their month-end invoices. A store the billing service
 * bills adds its card on the billing pages instead (louez-billing docs/api, Q39).
 */
export async function openBillingPortal() {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, url: null };
  // Never inside the Louez app (lib/native/purchases.ts).
  const nativeRefusal = await refuseInNativeApp();
  if (nativeRefusal) return { ...nativeRefusal, url: null };
  const store = await getCurrentStore()
  if (!store) throw new Error('Unauthorized')

  if (!hasPermission(store.role, 'manage_settings')) {
    throw new Error('errors.permissionDenied')
  }

  // Refuses with platform billing off, and never creates a customer for a store the
  // billing service bills.
  await getPlatformCustomerId(store.id)
  if (!(await legacyBillingApplies(store.id, new Date()))) {
    return { url: BILLING_SETTINGS_PATH }
  }
  return createCustomerPortalSession(store.id)
}

export async function cancelSubscription() {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, url: null };
  const store = await getCurrentStore()
  if (!store) throw new Error('Unauthorized')

  if (!hasPermission(store.role, 'manage_settings')) {
    throw new Error('errors.permissionDenied')
  }

  const result = await cancelSub(store.id)
  revalidatePath('/dashboard/settings/subscription')
  return result
}

/**
 * Owner-initiated switch to pay-as-you-go. Immediate on the free plan; deferred to
 * period end on a paid plan (avoids double billing). Returns the outcome so the UI
 * can confirm or show the effective date.
 */
export async function switchToPayAsYouGo() {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, url: null };
  // Never inside the Louez app (lib/native/purchases.ts).
  const nativeRefusal = await refuseInNativeApp();
  if (nativeRefusal) return { ...nativeRefusal, url: null };
  const store = await getCurrentStore()
  if (!store) return { error: 'errors.unauthorized' as const }

  if (!hasPermission(store.role, 'manage_settings')) {
    return { error: 'errors.permissionDenied' as const }
  }

  try {
    const result = await switchToPayg(store.id)
    revalidatePath('/dashboard/settings/subscription')
    return { success: true as const, ...result }
  } catch (error) {
    console.error('Error switching to pay-as-you-go:', error)
    return { error: 'errors.switchFailed' as const }
  }
}

export async function reactivateSubscription() {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return { ...demoRefusal, url: null };
  // Never inside the Louez app (lib/native/purchases.ts).
  const nativeRefusal = await refuseInNativeApp();
  if (nativeRefusal) return { ...nativeRefusal, url: null };
  const store = await getCurrentStore()
  if (!store) throw new Error('Unauthorized')

  if (!hasPermission(store.role, 'manage_settings')) {
    throw new Error('errors.permissionDenied')
  }

  const result = await reactivateSub(store.id)
  revalidatePath('/dashboard/settings/subscription')
  return result
}
