import { after } from 'next/server'
import Stripe from 'stripe'
import { stripe } from './client'
import { discountsForNewPrice, planDiscount } from './plan-discount'
import {
  reservePlanTerms,
  rememberPlanCheckout,
  recordPaidPlan,
  endPlanTerms,
  effectiveSubscription,
} from '@/lib/billing/plan-terms'
import { db, markSubscriptionRow, type Transaction } from '@louez/db'
import { stores, subscriptions, users, storeMembers } from '@louez/db'
import { eq, and } from 'drizzle-orm'
import { findPlanPrice, getPlan, getPlans, type Plan, type Currency } from '@/lib/plans'
import { getPlanPriceIn } from '@/lib/billing/plan-pricing'
import { BillingDisabledError, isBillingEnabled } from '@/lib/billing/mode'
import { getEffectivePolicy } from '@/lib/billing/policy'
import { type BillingAlerts, createBillingAlerts } from '@/lib/billing-sync/alerts'
import { isStripeNotFound } from '@/lib/billing-sync/gross-backfill-core'
import { syncPlanSoon } from '@/lib/billing-sync/plan-sync-soon'
import { log } from '@/lib/evlog'
import { ensurePlanRow } from '@/lib/pay-as-you-go/pricing-lock'
import { lockPlanInForce } from '@/lib/plan-limits'
import {
  enqueueStoreLifecycleEvent,
  type StoreLifecycleEventInput,
} from '@/lib/product-analytics/lifecycle-events'
import {
  hasLiveSubscription,
  subscriptionEnded,
  type SubscriptionRowStatus,
} from '@/lib/stripe/subscription-status'
import { env } from '@/env'

// Every write to a subscription row marks the store's store and legacy_store snapshots
// for the billing service in the same transaction (markSubscriptionRow). Stripe calls
// stay before it. The two row writers below also read the plan in force before and
// after the write (lockPlanInForce). When the write started, changed or ended it, they
// send it within seconds once committed, for a store the billing service bills
// (syncPlanSoon). Any other write, such as a renewal or a status in Stripe's retry
// window, leaves the plan to the cron: the service issues no version for it.

type SubscriptionColumns = Partial<Omit<typeof subscriptions.$inferInsert, 'id' | 'storeId'>>

/**
 * The lifecycle event a row write reports, decided in its transaction from the
 * subscription the row held before it (docs/analytics/lifecycle.md): its outbox row
 * commits with the write, or not at all, and the outbox's cron sends it. Null reports
 * nothing, such as a redelivered checkout whose subscription the row already holds.
 */
export type SubscriptionLifecycle = (before: {
  stripeSubscriptionId: string | null
}) => StoreLifecycleEventInput | null

/** Queues `lifecycle`'s event in `tx`, with the row locked (lockPlanInForce). */
async function enqueueLifecycle(
  tx: Transaction,
  storeId: string,
  lifecycle: SubscriptionLifecycle | undefined,
): Promise<void> {
  if (!lifecycle) return
  const [before] = await tx
    .select({ stripeSubscriptionId: subscriptions.stripeSubscriptionId })
    .from(subscriptions)
    .where(eq(subscriptions.storeId, storeId))
  const event = lifecycle({ stripeSubscriptionId: before?.stripeSubscriptionId ?? null })
  if (event) await enqueueStoreLifecycleEvent(tx, event)
}

/**
 * Updates a store's row, creating it first (ensurePlanRow): with the pricing the store
 * already pays when Louez's legacy code bills it at `at`, with no pricing when the
 * billing service does.
 */
async function updateStoreSubscription(
  storeId: string,
  values: SubscriptionColumns,
  at: Date = new Date(),
  lifecycle?: SubscriptionLifecycle,
  activation?: { version?: string; at: Date },
) {
  const planChanged = await db.transaction(async (tx) => {
    await ensurePlanRow(tx, storeId, at)
    const planBefore = await lockPlanInForce(tx, storeId)
    await enqueueLifecycle(tx, storeId, lifecycle)
    await tx
      .update(subscriptions)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(subscriptions.storeId, storeId))
    if (activation && values.status !== 'cancelled' && values.planSlug) {
      await recordPaidPlan(tx, storeId, activation.version, activation.at, values.planSlug)
    } else if (values.planSlug) {
      await endPlanTerms(tx, storeId, values.planSlug)
    }
    await markSubscriptionRow(tx, storeId)
    return (await lockPlanInForce(tx, storeId)) !== planBefore
  })
  if (planChanged) syncPlanSoon(storeId)
}

/** Updates the store's row `row.id`; the platform webhook's subscription update writes through it too. */
export async function updateSubscriptionRow(
  row: { id: string; storeId: string },
  values: SubscriptionColumns,
  lifecycle?: SubscriptionLifecycle,
  interval?: 'monthly' | 'yearly',
) {
  const planChanged = await db.transaction(async (tx) => {
    const planBefore = await lockPlanInForce(tx, row.storeId)
    await enqueueLifecycle(tx, row.storeId, lifecycle)
    await tx
      .update(subscriptions)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(subscriptions.id, row.id))
    if (values.planSlug) await endPlanTerms(tx, row.storeId, values.planSlug, interval)
    await markSubscriptionRow(tx, row.storeId)
    return (await lockPlanInForce(tx, row.storeId)) !== planBefore
  })
  if (planChanged) syncPlanSoon(row.storeId)
}

/**
 * Why a plan checkout or a plan change cannot go on. The actions answer
 * `errors.unsupportedOperation`, except for the three payment refusals, which have their
 * own message (PLAN_PAYMENT_ERRORS in lib/api/subscriptions-port.ts).
 */
export type SubscriptionPlanRefusal =
  /** A checkout while the row holds a live subscription: change its plan instead. */
  | 'live_subscription'
  | 'offer_changed'
  /**
   * The owner keeps the plan, but no plan change waits for the end of the paid period:
   * it has started, or was dropped, since the page was loaded.
   */
  | 'no_pending_plan_change'
  /** A subscription with more or fewer than one item: Louez never makes one. */
  | 'subscription_items'
  /** Stripe cannot move a subscription to another currency. */
  | 'currency'
  /**
   * Stripe could not charge a plan change's difference at once: the card was declined.
   * The subscription has not changed.
   */
  | 'payment_failed'
  /**
   * The bank asks to confirm the payment of the difference (3D Secure), which an update
   * cannot do. The subscription has not changed.
   */
  | 'payment_confirmation_required'
  /**
   * The customer has no card to charge the difference to, such as a store whose trial
   * Checkout collected none. The subscription has not changed.
   */
  | 'no_payment_method'

export class SubscriptionPlanError extends Error {
  readonly reason: SubscriptionPlanRefusal

  constructor(reason: SubscriptionPlanRefusal) {
    super(`Plan change refused: ${reason}`)
    this.name = 'SubscriptionPlanError'
    this.reason = reason
  }
}

interface CreateCheckoutSessionOptions {
  storeId: string
  planSlug: string
  interval: 'monthly' | 'yearly'
  currency: Currency
  trialDays?: number
  stripeCouponId?: string
  offerVersion?: number
  successUrl: string
  cancelUrl: string
  /** The Klibon affiliate code, checked by parseAffiliateReferral (lib/acquisition/klibon.ts). */
  affiliateReferral?: string
}

/**
 * The store's customer on the platform Stripe account for a charge at `at`, read
 * without creating one (louez-billing docs/api, README §8.4). For a store the billing
 * service bills at `at`, only the service holds one: the policy's `stripeCustomerId`,
 * null until the owner adds a card on the billing pages. For a store legacy at `at`,
 * the policy's customer once the service has adopted it, otherwise the one Louez
 * created (`subscriptions`). Null with LOUEZ_BILLING off, without a read.
 */
async function findPlatformCustomer(
  storeId: string,
  at: Date,
): Promise<{ readonly customerId: string | null; readonly legacy: boolean }> {
  const effective = await getEffectivePolicy(storeId, at)
  const fromPolicy = effective.policy?.stripeCustomerId ?? null
  if (!effective.legacyBillingApplies || fromPolicy) {
    return { customerId: fromPolicy, legacy: effective.legacyBillingApplies }
  }
  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
    columns: { stripeCustomerId: true },
  })
  return { customerId: row?.stripeCustomerId ?? null, legacy: true }
}

/**
 * Creates a store's platform customer, as Louez always has (`metadata.storeId`), and
 * saves its id on the store's row at once, so an abandoned checkout or a retry never
 * creates a second one. For a store legacy at `at`, and for the plan checkout of a store
 * the billing service bills that holds no customer yet (README §8.4). A store with no
 * row yet gets the one ensurePlanRow gives it, so saving the id never changes what it
 * is charged.
 */
async function createPlatformCustomer(storeId: string, at: Date): Promise<string> {
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, storeId),
    columns: { id: true, name: true, email: true, userId: true },
  })

  if (!store) {
    throw new Error('Store not found')
  }

  const ownerMember = await db
    .select({ email: users.email })
    .from(storeMembers)
    .innerJoin(users, eq(storeMembers.userId, users.id))
    .where(and(eq(storeMembers.storeId, storeId), eq(storeMembers.role, 'owner')))
    .limit(1)
    .then((res) => res[0])

  const customer = await stripe.customers.create({
    email: store.email || ownerMember?.email || undefined,
    name: store.name,
    metadata: {
      storeId: store.id,
      userId: store.userId,
    },
  })

  await updateStoreSubscription(storeId, { stripeCustomerId: customer.id }, at)

  return customer.id
}

/**
 * The store's platform customer for a charge at `at` (findPlatformCustomer), created
 * when a store legacy at `at` has none. Refuses when platform billing is off: such an
 * instance charges no store and writes no billing rows.
 */
async function resolvePlatformCustomer(
  storeId: string,
  at: Date,
): Promise<{ readonly customerId: string | null; readonly legacy: boolean }> {
  if (!isBillingEnabled()) {
    throw new BillingDisabledError('charge a store through the platform Stripe account')
  }
  const found = await findPlatformCustomer(storeId, at)
  if (found.customerId || !found.legacy) return found
  return { customerId: await createPlatformCustomer(storeId, at), legacy: true }
}

/**
 * The store's platform customer for a charge now: SMS and AI top-ups, the
 * pay-as-you-go card portal (louez-billing docs/api, README §8.4).
 *
 * A legacy store keeps the customer Louez created, and gets one when it has none, as
 * before, until B. For a store the billing service bills, Louez never creates one:
 * null until the service has one. The caller then starts no charge and sends the owner
 * to the billing settings to add a card (Q39).
 */
export async function getPlatformCustomerId(storeId: string): Promise<string | null> {
  return (await resolvePlatformCustomer(storeId, new Date())).customerId
}

/**
 * The platform customer a charge of Louez's own billing for a fact at `at` goes to:
 * the month-end invoice, at the end of its month as the run chose the store, a legacy
 * store's plan checkout, a referral credit. Throws for a store Louez's legacy code
 * does not bill at `at`. A store legacy at `at` keeps its customer of then, and gets
 * one when it has none, also once the billing service bills it: Louez still invoices
 * its last legacy month (README §8.3, §8.4).
 */
export async function getLegacyPlatformCustomerId(
  storeId: string,
  at: Date = new Date(),
): Promise<string> {
  const { customerId, legacy } = await resolvePlatformCustomer(storeId, at)
  if (!legacy || !customerId) {
    throw new Error(
      `Store ${storeId} is billed by the billing service at ${at.toISOString()}: no Louez platform charge`,
    )
  }
  return customerId
}

/**
 * The platform customer a store's plan checkout bills (louez-billing docs/api, README
 * §8.4, Q46). A store legacy now keeps Louez's own (getLegacyPlatformCustomerId). A
 * store the billing service bills takes the policy's customer, else the one on its
 * row, else one Louez creates and keeps on its row. Top-ups never use this: they take
 * the policy's customer only (getPlatformCustomerId).
 */
export async function getPlanCustomerId(storeId: string): Promise<string> {
  if (!isBillingEnabled()) {
    throw new BillingDisabledError('charge a store through the platform Stripe account')
  }
  const now = new Date()
  const effective = await getEffectivePolicy(storeId, now)
  if (effective.legacyBillingApplies) return getLegacyPlatformCustomerId(storeId, now)
  const fromPolicy = effective.policy?.stripeCustomerId
  if (fromPolicy) return fromPolicy
  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
    columns: { stripeCustomerId: true },
  })
  return row?.stripeCustomerId || createPlatformCustomer(storeId, now)
}

/** The parts of a retrieved Stripe customer the off-session check reads. */
export type RetrievedPlatformCustomer = {
  readonly id: string
  readonly deleted?: unknown
  readonly metadata?: Readonly<Record<string, string>> | null
  readonly invoice_settings?: { readonly default_payment_method?: unknown } | null
  readonly default_source?: unknown
}

export type OffSessionCustomer =
  | { readonly ok: true; readonly customerId: string }
  | {
      readonly ok: false
      readonly reason:
        | 'no_customer'
        | 'unavailable'
        | 'deleted'
        | 'other_store'
        | 'no_payment_method'
    }

/**
 * The store a platform customer belongs to: `metadata.billing_store_id`, which the
 * billing service sets, otherwise the `metadata.storeId` Louez sets (README §8.4, §9).
 */
export function platformCustomerStoreId(customer: RetrievedPlatformCustomer): string | null {
  return customer.metadata?.billing_store_id || customer.metadata?.storeId || null
}

/** Whether an off-session charge of `storeId` may use this customer (README §8.4). */
export function checkOffSessionCustomer(
  customer: RetrievedPlatformCustomer,
  storeId: string,
): OffSessionCustomer {
  if (customer.deleted === true) return { ok: false, reason: 'deleted' }
  if (platformCustomerStoreId(customer) !== storeId) return { ok: false, reason: 'other_store' }
  const hasPaymentMethod = Boolean(
    customer.invoice_settings?.default_payment_method || customer.default_source,
  )
  if (!hasPaymentMethod) return { ok: false, reason: 'no_payment_method' }
  return { ok: true, customerId: customer.id }
}

export type OffSessionCustomerOptions = {
  readonly alerts?: BillingAlerts
  readonly retrieveCustomer?: (customerId: string) => Promise<RetrievedPlatformCustomer>
}

/**
 * The customer an off-session charge (the AI auto top-up) may use: the store's platform
 * customer, never a new one, retrieved from Stripe, not deleted, with a default payment
 * method, and whose metadata names this store (README §8.4). A customer that names
 * another store is refused with an alert. The request handlers that charge wait for
 * this answer, so the alert's Discord part runs after theirs (`after`).
 */
export async function getOffSessionCustomer(
  storeId: string,
  options: OffSessionCustomerOptions = {},
): Promise<OffSessionCustomer> {
  const alerts = options.alerts ?? createBillingAlerts({ schedule: after })
  const retrieveCustomer =
    options.retrieveCustomer ?? ((customerId: string) => stripe.customers.retrieve(customerId))
  const { customerId } = await findPlatformCustomer(storeId, new Date())
  if (!customerId) return { ok: false, reason: 'no_customer' }
  let customer: RetrievedPlatformCustomer
  try {
    customer = await retrieveCustomer(customerId)
  } catch (error) {
    log.error(
      'billing',
      `could not retrieve platform customer ${customerId} of store ${storeId}: ${error instanceof Error ? error.message : String(error)}`,
    )
    return { ok: false, reason: 'unavailable' }
  }
  const checked = checkOffSessionCustomer(customer, storeId)
  if (!checked.ok && checked.reason === 'other_store') {
    await alerts.alert(
      'platform_customer_mismatch',
      `platform customer ${customerId} of store ${storeId} names store ${platformCustomerStoreId(customer) ?? 'none'} in its metadata: off-session charge refused`,
    )
  }
  return checked
}

/**
 * The subscription a row holds, as Stripe has it now: read before a plan checkout is
 * refused or a plan changes in place. One Stripe has ended (canceled,
 * incomplete_expired) or no longer has means the webhook missed its `.deleted`: the row
 * ends as that handler ends it (endSubscriptionToPayAsYouGo), so the store is back on
 * pay-as-you-go with both marks, and the answer is null.
 */
async function currentHeldSubscription(row: {
  readonly id: string
  readonly storeId: string
  readonly stripeSubscriptionId: string
}) {
  const current = await stripe.subscriptions
    .retrieve(row.stripeSubscriptionId, { expand: ['discounts'] })
    .catch((error: unknown) => {
      if (isStripeNotFound(error)) return null
      throw error
    })
  if (current && !subscriptionEnded(current.status)) return current
  log.warn(
    'billing',
    `store ${row.storeId}: its row holds subscription ${row.stripeSubscriptionId}, which Stripe ${current ? `has ${current.status}` : 'no longer has'}, so the row goes back to pay-as-you-go`,
  )
  await endSubscriptionToPayAsYouGo(row.id, row.stripeSubscriptionId)
  return null
}

/**
 * How long a plan Checkout stays payable. Stripe's minimum is 30 minutes after it
 * creates the session; the extra minute covers the request and the clocks' drift.
 */
const PLAN_CHECKOUT_LIFETIME_SECONDS = 31 * 60

/**
 * Expires the plan Checkouts the store left open on its customer, before it opens
 * another: each one paid would start a plan subscription of its own. A Checkout that
 * cannot be listed or expired is logged and does not stop the new one; the checkout
 * webhook then keeps the subscription the row holds (handleSubscriptionCheckoutCompleted).
 */
async function expireOpenPlanCheckouts(storeId: string, customerId: string): Promise<void> {
  const open = await stripe.checkout.sessions
    .list({ customer: customerId, status: 'open', limit: 100 })
    .then((listed) => listed.data)
    .catch((error: unknown) => {
      log.error(
        'billing',
        `could not list the open Checkouts of customer ${customerId} of store ${storeId}: ${error instanceof Error ? error.message : String(error)}`,
      )
      return []
    })
  for (const session of open) {
    if (session.mode !== 'subscription' || session.metadata?.storeId !== storeId) continue
    try {
      await stripe.checkout.sessions.expire(session.id)
    } catch (error) {
      log.error(
        'billing',
        `could not expire plan Checkout ${session.id} of store ${storeId}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
}

export async function createSubscriptionCheckoutSession({
  storeId,
  planSlug,
  interval,
  currency,
  trialDays,
  stripeCouponId,
  offerVersion,
  successUrl,
  cancelUrl,
  affiliateReferral,
}: CreateCheckoutSessionOptions) {
  // Louez bills plans to every store, new ones included (README §8.7), on cloud only.
  if (!isBillingEnabled()) {
    throw new BillingDisabledError('sell a plan through the platform Stripe account')
  }

  // Get the plan from code
  const plan = getPlan(planSlug)

  if (!plan) {
    throw new Error('Plan not found')
  }

  // The plan's price that bills `currency`: its own, with an amount in that currency, or
  // an earlier one in it (lib/billing/plan-pricing.ts).
  const priceId = await getPlanPriceIn(currency, plan.slug, interval)

  if (!priceId) {
    throw new Error(`Price not configured for this plan in ${currency.toUpperCase()}`)
  }

  // One live plan subscription per store: a second Checkout would leave the first one
  // billing. The plan page changes the live one in place (changeSubscriptionPlan). One
  // Stripe has ended no longer counts (currentHeldSubscription).
  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
    columns: { id: true, storeId: true, status: true, stripeSubscriptionId: true },
  })
  if (hasLiveSubscription(row) && (await currentHeldSubscription(row))) {
    throw new SubscriptionPlanError('live_subscription')
  }

  const until = Math.floor(Date.now() / 1000) + PLAN_CHECKOUT_LIFETIME_SECONDS
  const offer = await reservePlanTerms({
    storeId,
    planSlug,
    interval,
    currency,
    expectedVersion: offerVersion,
    until: new Date(until * 1000),
  })
  if (offer === 'changed') throw new SubscriptionPlanError('offer_changed')
  if (offer?.checkoutId) {
    const open = await stripe.checkout.sessions.retrieve(offer.checkoutId)
    if (
      open.status === 'open' &&
      open.metadata?.storeId === storeId &&
      open.metadata.planTermsVersion === String(offer.version) &&
      open.url
    )
      return { sessionId: open.id, url: open.url }
    throw new SubscriptionPlanError('offer_changed')
  }
  let customerId: string
  let coupon = stripeCouponId
  try {
    if (offer) {
      const discount = await planDiscount(storeId, offer, priceId)
      if (!discount) throw new SubscriptionPlanError('offer_changed')
      coupon = discount.coupon
    }
    customerId = await getPlanCustomerId(storeId)
  } catch (error) {
    if (offer) await rememberPlanCheckout(storeId, offer.version, null)
    throw error
  }
  const stripeCustomerId = customerId
  const hasTrial = !offer && Boolean(trialDays && trialDays > 0)

  // One open plan Checkout per store, payable for a short while only.
  await expireOpenPlanCheckouts(storeId, stripeCustomerId)
  const session = await stripe.checkout.sessions.create({
    customer: stripeCustomerId,
    mode: 'subscription',
    expires_at: until,
    line_items: [
      {
        price: priceId,
        quantity: 1,
      },
    ],
    // The price may bill several currencies: Checkout would otherwise pick the customer's.
    currency,
    success_url: successUrl,
    cancel_url: cancelUrl,
    // Klibon reads the affiliate's code here, and credits the subscription's invoices.
    ...(affiliateReferral ? { client_reference_id: affiliateReferral } : {}),
    subscription_data: {
      metadata: {
        storeId,
        planSlug: plan.slug,
        ...(offer && coupon ? { planTermsCoupon: coupon, planTermsPrice: priceId } : {}),
      },
      ...(hasTrial ? { trial_period_days: trialDays } : {}),
    },
    metadata: {
      storeId,
      planSlug: plan.slug,
      ...(offer ? { planTermsVersion: String(offer.version) } : {}),
    },
    // Do not force card collection when trial starts with no immediate amount due.
    payment_method_collection: hasTrial ? 'if_required' : 'always',
    // Allow updating existing customer's info during checkout
    // Required for tax_id_collection when customer already exists
    customer_update: {
      name: 'auto',
      address: 'auto',
    },
    // Apply platform admin discount if configured
    // Note: Stripe doesn't allow both discounts and allow_promotion_codes
    ...(coupon ? { discounts: [{ coupon }] } : offer ? {} : { allow_promotion_codes: true }),
    billing_address_collection: 'required',
    // Automatically calculate and add tax based on customer location
    automatic_tax: {
      enabled: true,
    },
    tax_id_collection: {
      enabled: true,
    },
  })

  if (offer && !(await rememberPlanCheckout(storeId, offer.version, session.id))) {
    await stripe.checkout.sessions.expire(session.id)
    throw new SubscriptionPlanError('offer_changed')
  }
  return {
    sessionId: session.id,
    url: session.url,
  }
}

/**
 * Why Stripe refused a plan change, when the refusal is about paying the difference at
 * once; null for any other error, which the caller rethrows. Stripe answers a card error
 * for a declined card, and for a bank asking for 3D Secure
 * (`subscription_payment_intent_requires_action`, or the decline code
 * `authentication_required`). For a customer without a card, it answers HTTP 400,
 * `resource_missing` with no `param` ("This customer has no attached payment source or
 * default payment method"); a missing object, such as a price, comes with a `param` or a
 * 404.
 */
function planChangePaymentRefusal(
  error: Stripe.errors.StripeError,
): SubscriptionPlanRefusal | null {
  if (error instanceof Stripe.errors.StripeCardError) {
    const asksConfirmation =
      error.code === 'subscription_payment_intent_requires_action' ||
      error.decline_code === 'authentication_required'
    return asksConfirmation ? 'payment_confirmation_required' : 'payment_failed'
  }
  if (
    error instanceof Stripe.errors.StripeInvalidRequestError &&
    error.statusCode === 400 &&
    error.code === 'resource_missing' &&
    !error.param
  ) {
    return 'no_payment_method'
  }
  return null
}

/** The id of the schedule attached to a subscription, or null. */
const attachedScheduleId = (subscription: Pick<Stripe.Subscription, 'schedule'>) =>
  typeof subscription.schedule === 'string'
    ? subscription.schedule
    : (subscription.schedule?.id ?? null)

/**
 * Drops the plan change the subscription's schedule holds for the end of the paid period
 * (schedulePlanChange). Stripe keeps the price it bills now, and manages the subscription
 * alone again. Every direct update of a plan subscription comes after it: while a
 * schedule is attached, Stripe refuses `cancel_at_period_end`, and would apply a new
 * price at once, crediting the difference to the customer's balance.
 */
async function releasePendingPlanChange(
  storeId: string,
  subscription: Pick<Stripe.Subscription, 'id' | 'schedule'>,
): Promise<void> {
  const scheduleId = attachedScheduleId(subscription)
  if (!scheduleId) return
  await stripe.subscriptionSchedules.release(scheduleId)
  log.info(
    'billing',
    `store ${storeId}: schedule ${scheduleId} released, so subscription ${subscription.id} keeps its price and drops its pending plan change`,
  )
}

/**
 * The phase of the subscription's schedule that has not started: the plan change waiting
 * for the end of the paid period (schedulePlanChange), with its price and the day it
 * starts. Null without a schedule, and once the new price bills: the schedule stays
 * attached through that phase.
 */
async function pendingSchedulePhase(subscription: Pick<Stripe.Subscription, 'schedule'>) {
  const scheduleId = attachedScheduleId(subscription)
  if (!scheduleId) return null
  const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId)
  const now = Date.now() / 1000
  const next = schedule.phases.find((phase) => phase.start_date > now)
  const price = next?.items[0]?.price
  if (!next || !price) return null
  return {
    priceId: typeof price === 'string' ? price : price.id,
    at: new Date(next.start_date * 1000),
  }
}

/** A plan change waiting for the end of the paid period, with what schedulePlanChange takes. */
type PendingPlan = {
  readonly plan: Plan
  readonly priceId: string
  readonly interval: 'monthly' | 'yearly'
  readonly at: Date
}

/**
 * The plan change waiting for the end of the paid period (pendingSchedulePhase), with
 * its plan and interval. Null without one, and for a price no plan has.
 */
async function readPendingPlan(
  subscription: Pick<Stripe.Subscription, 'schedule'>,
): Promise<PendingPlan | null> {
  const phase = await pendingSchedulePhase(subscription)
  if (!phase) return null
  const billed = findPlanPrice(getPlans(), phase.priceId)
  return billed ? { plan: billed.plan, interval: billed.interval, ...phase } : null
}

/**
 * Puts the new price on the subscription at the end of its paid period, with a schedule:
 * until then, it bills the price it bills now; the renewal invoice charges the new
 * price, and the schedule then releases the subscription. Nothing is credited, so no
 * balance reaches the customer, which Stripe would spend on whichever invoice comes
 * first: an AI top-up, a pay-as-you-go month-end, the billing service's own. Tested in
 * Stripe's test mode on 2026-10-29: the phases must name the subscription's discounts,
 * or its coupon is dropped at once and for good; automatic tax comes from the schedule's
 * default settings. When the update fails, the schedule is released, leaving the
 * subscription as it was.
 */
async function schedulePlanChange(
  storeId: string,
  current: Stripe.Subscription,
  item: Stripe.SubscriptionItem,
  plan: Plan,
  priceId: string,
  interval: 'monthly' | 'yearly',
): Promise<Date> {
  const schedule = await stripe.subscriptionSchedules.create({ from_subscription: current.id })
  const [paid] = schedule.phases
  try {
    if (!paid?.end_date) throw new Error(`schedule ${schedule.id} has no current phase`)
    const discounts = current.discounts.map((discount) => ({
      discount: typeof discount === 'string' ? discount : discount.id,
    }))
    const nextDiscounts = discountsForNewPrice(current, priceId)
    await stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: 'release',
      proration_behavior: 'none',
      phases: [
        {
          items: [{ price: item.price.id, quantity: 1 }],
          start_date: paid.start_date,
          end_date: paid.end_date,
          discounts,
        },
        {
          items: [{ price: priceId, quantity: 1 }],
          duration: { interval: interval === 'yearly' ? 'year' : 'month', interval_count: 1 },
          discounts: nextDiscounts ?? discounts,
          metadata: {
            planSlug: plan.slug,
            ...(nextDiscounts !== undefined ? { planTermsCoupon: '', planTermsPrice: '' } : {}),
          },
        },
      ],
    })
    return new Date(paid.end_date * 1000)
  } catch (error) {
    await stripe.subscriptionSchedules.release(schedule.id).catch((releaseError: unknown) => {
      log.error(
        'billing',
        `store ${storeId}: could not release schedule ${schedule.id} after a failed plan change: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`,
      )
    })
    throw error
  }
}

/**
 * Puts back what a plan change undid before it failed, so the owner's error is the whole
 * story: the pending plan change it released (`pending`), or the cancellation it lifted,
 * with the switch to pay-as-you-go the owner had asked for (`cancellation`, read on the
 * subscription before the change). The change failed with the price the store pays still
 * billed. A failure here is logged, and the caller still throws the change's own error.
 */
async function restoreAfterFailedChange(
  storeId: string,
  current: Stripe.Subscription,
  item: Stripe.SubscriptionItem,
  undone: { readonly pending: PendingPlan | null; readonly cancellation: boolean },
): Promise<void> {
  const failed = (what: string, error: unknown) =>
    log.error(
      'billing',
      `store ${storeId}: could not put back ${what} of subscription ${current.id} after a failed plan change: ${error instanceof Error ? error.message : String(error)}`,
    )
  if (undone.cancellation) {
    await stripe.subscriptions
      .update(current.id, {
        cancel_at_period_end: true,
        metadata: { pendingBillingMode: current.metadata.pendingBillingMode ?? '' },
      })
      .catch((error: unknown) => failed('the cancellation', error))
  }
  const { pending } = undone
  if (pending) {
    await schedulePlanChange(
      storeId,
      current,
      item,
      pending.plan,
      pending.priceId,
      pending.interval,
    ).then(
      () =>
        log.info(
          'billing',
          `store ${storeId}: the plan change to ${pending.plan.slug} ${pending.interval} waits again for the end of the paid period`,
        ),
      (error: unknown) => failed('the pending plan change', error),
    )
  }
}

/**
 * What a plan change did. `in_place`: the subscription bills the new price from now on,
 * and Stripe has charged the difference. `scheduled`: the new plan starts `at`, the end
 * of the paid period; the store keeps its plan until then. `kept`: the store asked for
 * the price it pays, so it keeps it, and a pending change is dropped.
 * `subscription_ended`: the row holds no live subscription, or one Stripe had ended, which
 * puts the row back on pay-as-you-go; the plan is bought through Checkout.
 */
export type PlanChangeOutcome =
  | { readonly kind: 'in_place' }
  | { readonly kind: 'scheduled'; readonly planSlug: string; readonly at: Date }
  | { readonly kind: 'kept' }
  | { readonly kind: 'subscription_ended' }

/**
 * What a plan change would do, as Stripe previews it: `now`, with what Stripe charges at
 * once (0 during a trial), or `at_period_end`, with the day the new plan starts.
 * `subscription_ended` as for PlanChangeOutcome.
 */
export type PlanChangePreview =
  | { readonly kind: 'now'; readonly amountDue: number; readonly currency: string }
  | { readonly kind: 'at_period_end'; readonly at: Date }
  | { readonly kind: 'subscription_ended' }

/**
 * The plan, its price and the store's live subscription with its one item, for a plan
 * change. Null when the row holds no live subscription, such as one a preview has just
 * ended, or when Stripe had ended it (currentHeldSubscription): the plan is then bought
 * through Checkout.
 */
async function planChangeTarget(
  storeId: string,
  planSlug: string,
  interval: 'monthly' | 'yearly',
  currency: Currency,
) {
  if (!isBillingEnabled()) {
    throw new BillingDisabledError('change a plan on the platform Stripe account')
  }
  const plan = getPlan(planSlug)
  if (!plan) {
    throw new Error('Plan not found')
  }
  // The plans may no longer sell in the subscription's currency: no change then.
  const priceId = await getPlanPriceIn(currency, plan.slug, interval)
  if (!priceId) {
    throw new SubscriptionPlanError('currency')
  }

  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
    columns: { id: true, storeId: true, status: true, stripeSubscriptionId: true },
  })
  if (!hasLiveSubscription(row)) return null

  const current = await currentHeldSubscription(row)
  if (!current) return null
  const [item, ...others] = current.items.data
  if (!item || others.length > 0) {
    throw new SubscriptionPlanError('subscription_items')
  }
  // A price may bill several currencies: the subscription's is the one it bills.
  if (current.currency.toLowerCase() !== currency.toLowerCase()) {
    throw new SubscriptionPlanError('currency')
  }
  return { plan, priceId, row, current, item }
}

/**
 * What Stripe would invoice at once if the item took `priceId` with `always_invoice`: a
 * total below zero is a credit, which Louez never leaves on the customer's balance, so
 * that change waits for the end of the paid period (changeSubscriptionPlan). The preview
 * reads the subscription's discounts and taxes, and works while a schedule is attached.
 */
function previewInvoiceNow(
  current: Stripe.Subscription,
  item: Stripe.SubscriptionItem,
  priceId: string,
) {
  const discounts = discountsForNewPrice(current, priceId)
  return stripe.invoices.createPreview({
    ...(discounts !== undefined ? { discounts } : {}),
    customer: typeof current.customer === 'string' ? current.customer : current.customer.id,
    subscription: current.id,
    subscription_details: {
      items: [{ id: item.id, price: priceId }],
      proration_behavior: 'always_invoice',
    },
  })
}

/**
 * What changeSubscriptionPlan would do now, for the change dialog: Stripe's preview of
 * the invoice the change creates at once. Changes nothing in Stripe; a row whose
 * subscription Stripe has ended goes back to pay-as-you-go, as for the change.
 */
export async function previewSubscriptionPlanChange(
  storeId: string,
  planSlug: string,
  interval: 'monthly' | 'yearly',
  currency: Currency,
): Promise<PlanChangePreview> {
  const target = await planChangeTarget(storeId, planSlug, interval, currency)
  if (!target) return { kind: 'subscription_ended' }
  const preview = await previewInvoiceNow(target.current, target.item, target.priceId)
  if (preview.total < 0) {
    return { kind: 'at_period_end', at: new Date(target.item.current_period_end * 1000) }
  }
  return { kind: 'now', amountDue: preview.amount_due, currency: preview.currency }
}

/**
 * Moves the store's live plan subscription to another plan or interval on the same
 * Stripe subscription, for every store (plans-for-new-stores decision 5). Stripe first
 * previews the invoice the change would create at once (previewInvoiceNow).
 *
 * A change that costs something, or nothing, applies now: the item gets the plan's price,
 * and Stripe invoices and charges the prorated difference at once, not on the renewal
 * invoice, which a store that cancels first never pays. It applies only if Stripe takes
 * that payment now: a declined card, a bank that asks for a confirmation, or a customer
 * with no card leaves the subscription as it was and throws a SubscriptionPlanError
 * (planChangePaymentRefusal). A cancellation the owner scheduled is lifted, as buying the
 * new plan would have done.
 *
 * A change that would leave a credit starts at the end of the paid period instead
 * (schedulePlanChange), after the cancellation is lifted.
 * The row keeps its plan until Stripe switches the price: `customer.subscription.updated`
 * then writes the plan from the price (handleSubscriptionUpdated). Known limit: Pro
 * yearly to Ultra monthly leaves a credit, as the unused year exceeds a month, so it
 * waits for the year's end; Ultra yearly switches at once.
 *
 * A pending change is dropped first (releasePendingPlanChange), and asking for the price
 * the store pays keeps it. When Stripe refuses the change, or the schedule, what it undid
 * is put back (restoreAfterFailedChange): the pending change, or the lifted cancellation. A row
 * without a live subscription changes nothing in Stripe, and one whose subscription
 * Stripe has ended goes back to pay-as-you-go (planChangeTarget).
 */
export async function changeSubscriptionPlan(
  storeId: string,
  planSlug: string,
  interval: 'monthly' | 'yearly',
  currency: Currency,
): Promise<PlanChangeOutcome> {
  const target = await planChangeTarget(storeId, planSlug, interval, currency)
  if (!target) return { kind: 'subscription_ended' }
  const { plan, priceId, row, current, item } = target

  const samePrice = item.price.id === priceId
  // Read before the release, so a failed read keeps the pending change.
  const credits = !samePrice && (await previewInvoiceNow(current, item, priceId)).total < 0
  // Read before the release too, to put it back if the change fails.
  const pending = samePrice ? null : await readPendingPlan(current)
  await releasePendingPlanChange(storeId, current)
  if (samePrice && !current.cancel_at_period_end) return { kind: 'kept' }

  if (credits) {
    if (current.cancel_at_period_end) {
      await stripe.subscriptions.update(current.id, {
        cancel_at_period_end: false,
        metadata: { pendingBillingMode: '' },
      })
    }
    let at: Date
    try {
      at = await schedulePlanChange(storeId, current, item, plan, priceId, interval)
    } catch (error) {
      await restoreAfterFailedChange(storeId, current, item, {
        pending,
        cancellation: current.cancel_at_period_end,
      })
      throw error
    }
    if (current.cancel_at_period_end) {
      await updateSubscriptionRow(row, { cancelAtPeriodEnd: false })
    }
    log.info(
      'billing',
      `plan change of store ${storeId} to ${plan.slug} ${interval}: it would leave a credit, so it starts at the end of the paid period, ${at.toISOString()}`,
    )
    return { kind: 'scheduled', planSlug: plan.slug, at }
  }

  const discounts = discountsForNewPrice(current, priceId)
  try {
    await stripe.subscriptions.update(current.id, {
      ...(discounts !== undefined ? { discounts } : {}),
      items: [{ id: item.id, price: priceId }],
      proration_behavior: 'always_invoice',
      payment_behavior: 'error_if_incomplete',
      cancel_at_period_end: false,
      metadata: {
        planSlug: plan.slug,
        pendingBillingMode: '',
        ...(discounts !== undefined ? { planTermsCoupon: '', planTermsPrice: '' } : {}),
      },
    })
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeError)) throw error
    const refusal = planChangePaymentRefusal(error)
    if (!refusal) throw error
    // Stripe left the subscription as it was. Only its codes are logged, never the card.
    log.warn(
      'billing',
      `plan change of store ${storeId} to ${plan.slug}: Stripe could not charge the difference (${refusal}, ${error.code ?? 'no code'}${error.decline_code ? `, ${error.decline_code}` : ''})`,
    )
    await restoreAfterFailedChange(storeId, current, item, { pending, cancellation: false })
    throw new SubscriptionPlanError(refusal)
  }
  await updateSubscriptionRow(
    row,
    { planSlug: plan.slug, cancelAtPeriodEnd: false },
    undefined,
    interval,
  )
  return { kind: 'in_place' }
}

/**
 * Keeps the plan the store pays: drops the plan change that waits for the end of the
 * paid period (releasePendingPlanChange). Without one, as on a page loaded before the
 * new plan started, it changes nothing and throws a SubscriptionPlanError
 * (`no_pending_plan_change`): releasing a schedule whose new price already bills would
 * keep that price, not the old one.
 */
export async function keepCurrentPlan(storeId: string): Promise<void> {
  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
    columns: { stripeSubscriptionId: true },
  })
  if (!row?.stripeSubscriptionId) throw new SubscriptionPlanError('no_pending_plan_change')
  const current = await stripe.subscriptions.retrieve(row.stripeSubscriptionId)
  if (!(await pendingSchedulePhase(current))) {
    throw new SubscriptionPlanError('no_pending_plan_change')
  }
  await releasePendingPlanChange(storeId, current)
}

export async function createCustomerPortalSession(storeId: string) {
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
  })

  if (!subscription?.stripeCustomerId) {
    throw new Error('No Stripe customer found for this store')
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: `${env.NEXT_PUBLIC_APP_URL}/dashboard/settings/subscription`,
  })

  return {
    url: session.url,
  }
}

export async function hasStripeCustomer(storeId: string): Promise<boolean> {
  const { customerId } = await findPlatformCustomer(storeId, new Date())
  return customerId !== null
}

/**
 * Whether the store's platform Stripe customer has a default payment method on file.
 * Read-only (never creates a customer); returns false when there is no customer yet.
 * Used to warn pay-as-you-go stores that their month-end invoice will be sent for
 * manual payment until a card is added.
 */
export async function storeHasDefaultPaymentMethod(storeId: string): Promise<boolean> {
  const { customerId } = await findPlatformCustomer(storeId, new Date())
  if (!customerId) return false

  try {
    const customer = await stripe.customers.retrieve(customerId)
    if (customer.deleted) return false
    return Boolean(customer.invoice_settings?.default_payment_method || customer.default_source)
  } catch (error) {
    console.error('Failed to check default payment method:', error)
    return false
  }
}

/**
 * Cancels the store's plan at the end of the paid period. A plan change waiting for that
 * end is dropped first: Stripe refuses a cancellation while a schedule is attached.
 */
export async function cancelSubscription(storeId: string) {
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
  })

  if (!subscription?.stripeSubscriptionId) {
    throw new Error('No active subscription found')
  }

  const current = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId)
  await releasePendingPlanChange(storeId, current)
  await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
    cancel_at_period_end: true,
  })

  // Update DB
  await updateSubscriptionRow(subscription, { cancelAtPeriodEnd: true })

  return { success: true }
}

/**
 * Lifts the cancellation, or the switch to pay-as-you-go, the owner scheduled. Neither
 * goes with a pending plan change, which they release; one left attached would make
 * Stripe refuse the update, so it is released too.
 */
export async function reactivateSubscription(storeId: string) {
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
  })

  if (!subscription?.stripeSubscriptionId) {
    throw new Error('No subscription found')
  }

  // Reactivate and clear any pending switch-to-PAYG flag (merge-safe metadata write).
  const current = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId)
  await releasePendingPlanChange(storeId, current)
  const metadata = { ...current.metadata }
  delete metadata.pendingBillingMode
  await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
    cancel_at_period_end: false,
    metadata: { ...metadata, pendingBillingMode: '' },
  })

  // Update DB
  await updateSubscriptionRow(subscription, { cancelAtPeriodEnd: false })

  return { success: true }
}

export type SwitchToPayAsYouGoResult =
  | { mode: 'immediate' }
  | { mode: 'deferred'; effectiveAt: Date | null }

/**
 * Owner-initiated switch to pay-as-you-go.
 * - With no active Stripe subscription (already PAYG / uninitialized): flips immediately.
 * - On a paid plan: schedules cancellation at period end and tags the Stripe
 *   subscription so the deletion webhook flips the mode then — no double billing. A plan
 *   change waiting for that end is dropped first (releasePendingPlanChange).
 * Neither changes the plan in force now: the immediate switch is for a row without a
 * Stripe subscription, which planInForce never counts, and the deferred one only sets
 * cancelAtPeriodEnd. The plan ends with the deletion webhook.
 */
export async function switchToPayAsYouGo(storeId: string): Promise<SwitchToPayAsYouGoResult> {
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
  })

  // Active paid subscription → defer to period end.
  if (subscription?.stripeSubscriptionId) {
    const current = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId)
    await releasePendingPlanChange(storeId, current)
    await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
      cancel_at_period_end: true,
      metadata: { ...current.metadata, pendingBillingMode: 'pay_as_you_go' },
    })
    await updateSubscriptionRow(subscription, { cancelAtPeriodEnd: true })
    return {
      mode: 'deferred',
      effectiveAt: subscription.currentPeriodEnd ?? null,
    }
  }

  // No active Stripe subscription (or no row yet) → switch immediately. Set planSlug
  // alongside billingMode so the row never carries a stale paid-plan slug with PAYG mode.
  // Only the mode changes: the store keeps the pricing stored on its row.
  await updateStoreSubscription(storeId, {
    planSlug: 'pay_as_you_go',
    billingMode: 'pay_as_you_go',
  })
  return { mode: 'immediate' }
}

/**
 * Record a paid plan bought through Stripe Checkout. Subscribing always lands the store on
 * subscription billing (covers an owner switching from pay-as-you-go). Only plan, mode and
 * Stripe columns change: the store keeps its pay-as-you-go pricing for when the
 * subscription ends, and with platform billing on a store without a row gets one with the
 * pricing it already pays.
 */
export async function activatePlanSubscription(input: {
  offerVersion?: string
  startedAt?: Date
  storeId: string
  planSlug: string
  stripeSubscriptionId: string
  stripeCustomerId: string
  /** rowStatus of the subscription's Stripe status. */
  status: SubscriptionRowStatus
  currentPeriodEnd: Date
  /** Its `subscription_started`, reported once the row holds the subscription. */
  lifecycle?: SubscriptionLifecycle
}) {
  await updateStoreSubscription(
    input.storeId,
    {
      planSlug: input.planSlug,
      billingMode: 'subscription',
      stripeSubscriptionId: input.stripeSubscriptionId,
      stripeCustomerId: input.stripeCustomerId,
      status: input.status,
      currentPeriodEnd: input.currentPeriodEnd,
      cancelAtPeriodEnd: false,
    },
    new Date(),
    input.lifecycle,
    { version: input.offerVersion, at: input.startedAt ?? new Date() },
  )
}

/**
 * Return a store to pay-as-you-go when its Stripe subscription ended (owner-scheduled
 * switch or lapse). The free tier no longer exists, so the store keeps working with no
 * monthly fee and is billed per rental at the pricing already stored on its row: only
 * plan, mode, status and Stripe columns change. With `stripeSubscriptionId`, only while
 * the row still holds that subscription.
 */
export async function endSubscriptionToPayAsYouGo(
  subscriptionRowId: string,
  stripeSubscriptionId?: string,
  lifecycle?: SubscriptionLifecycle,
) {
  const row = await db.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.id, subscriptionRowId),
      stripeSubscriptionId === undefined
        ? undefined
        : eq(subscriptions.stripeSubscriptionId, stripeSubscriptionId),
    ),
    columns: { id: true, storeId: true },
  })
  if (!row) return
  await updateSubscriptionRow(
    row,
    {
      planSlug: 'pay_as_you_go',
      billingMode: 'pay_as_you_go',
      status: 'active',
      stripeSubscriptionId: null,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
    },
    lifecycle,
  )
}

/**
 * The plan change waiting for the end of the paid period (schedulePlanChange): the plan
 * and interval of the schedule's next phase, and the day it starts. Null without a
 * schedule, for a price no plan has, and when Stripe cannot be read: the page then only
 * hides the line.
 */
async function readPendingPlanChange(
  storeId: string,
  subscription: Pick<Stripe.Subscription, 'id' | 'schedule'>,
): Promise<PendingPlanChange | null> {
  try {
    const pending = await readPendingPlan(subscription)
    return pending && { planSlug: pending.plan.slug, interval: pending.interval, at: pending.at }
  } catch (error) {
    log.error(
      'billing',
      `store ${storeId}: could not read schedule ${attachedScheduleId(subscription)} of subscription ${subscription.id}: ${error instanceof Error ? error.message : String(error)}`,
    )
    return null
  }
}

/** A plan change that starts at the end of the paid period, as the plan page shows it. */
export type PendingPlanChange = {
  readonly planSlug: string
  readonly interval: 'monthly' | 'yearly'
  readonly at: Date
}

export async function getSubscriptionWithPlan(storeId: string) {
  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
  })

  if (!row) return null
  const subscription = await effectiveSubscription(row)

  // Get plan from code
  const plan = getPlan(subscription.planSlug)

  // Get billing interval and currency from Stripe if subscription exists
  let billingInterval: 'monthly' | 'yearly' | null = null
  let billingCurrency: Currency | null = null
  // 'pay_as_you_go' when the owner scheduled a switch that takes effect at period end.
  let pendingBillingMode: string | null = null
  let pendingPlanChange: PendingPlanChange | null = null
  if (subscription.stripeSubscriptionId) {
    try {
      const stripeSubscription = await stripe.subscriptions.retrieve(
        subscription.stripeSubscriptionId,
        { expand: ['items.data'] },
      )
      pendingBillingMode = stripeSubscription.metadata?.pendingBillingMode || null
      const firstItem = stripeSubscription.items.data[0]
      if (firstItem?.price?.recurring?.interval === 'year') {
        billingInterval = 'yearly'
      } else if (firstItem?.price?.recurring?.interval === 'month') {
        billingInterval = 'monthly'
      }
      // The currency the subscription bills, which its price may not default to.
      billingCurrency = stripeSubscription.currency.toLowerCase()
      if (hasLiveSubscription(subscription)) {
        pendingPlanChange = await readPendingPlanChange(storeId, stripeSubscription)
      }
    } catch (error) {
      console.error('Error fetching Stripe subscription:', error)
    }
  }

  return {
    ...subscription,
    plan,
    billingInterval,
    billingCurrency,
    pendingBillingMode,
    pendingPlanChange,
  }
}

/**
 * Get the current plan slug for a store (lightweight version for sidebar)
 */
export async function getCurrentPlanSlug(storeId: string): Promise<string> {
  // Without platform billing every store is on the unlimited plan (see getStorePlan).
  if (!isBillingEnabled()) return 'pay_as_you_go'

  const row = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.storeId, storeId),
    columns: {
      storeId: true,
      planSlug: true,
      status: true,
      billingMode: true,
      stripeSubscriptionId: true,
    },
  })

  // No subscription, PAYG mode, or a cancelled paid plan all resolve to pay-as-you-go
  // (the free tier no longer exists).
  if (!row || row.billingMode === 'pay_as_you_go') {
    return 'pay_as_you_go'
  }

  if (row.status === 'cancelled') {
    return 'pay_as_you_go'
  }

  return (await effectiveSubscription(row)).planSlug
}

export { getPlans, getPlan, type Plan }
