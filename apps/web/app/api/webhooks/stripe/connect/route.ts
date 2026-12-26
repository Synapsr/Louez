import { completeExtensionPayment } from "@/lib/reservations/extension-service";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { eq } from "drizzle-orm";
import type Stripe from "stripe";

import { failMarketplaceBookingAttempt } from "@louez/api/services";
import { completeActiveHandoff } from "@louez/api/services/handoffs";
import { readAccountStatus } from "@louez/api/adapters/stripe-connect";
import {
  completeConnectAccountMigration,
  findConnectAccounts,
  recordConnectAccountDeauthorized,
  writeActiveAccountColumns,
} from "@louez/api/services/stripe-connect";
import { changeSystemReservationStatus } from "@louez/api/services/system-reservation-status";
import { db } from "@louez/db";
import { payments, reservationActivity, reservations, stores } from "@louez/db";
import type { NotificationSettings, StoreSettings } from "@louez/types";

import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { notifyStripeConnected } from "@/lib/discord/platform-notifications";
import { log } from "@/lib/evlog";
import { tryGenerateInvoiceForPayment } from "@/lib/invoicing/service";
import {
  getStoreBilling,
  parseFeeMetadata,
  recordMarketplaceFee,
  recordReservationFee,
} from "@/lib/pay-as-you-go";
import { maybeGrantReferrerReward } from "@/lib/referral/rewards";
import { stripe } from "@/lib/stripe/client";
import {
  checkoutSessionAccount,
  isSessionCreationRow,
} from "@/lib/reservations/checkout-session-account";
import {
  checkoutSessionExpiredLine,
  hasExpiredLine,
  lockReservationRow,
  recordCheckoutSessionExpiry,
} from "@/lib/reservations/checkout-session-settlement";
import { completeCheckoutPayment } from "@/lib/reservations/complete-checkout-payment";
import { depositHoldDeps } from "@/lib/reservations/deposit-hold-live";
import { extensionSessionAccount } from "@/lib/reservations/extension-session-account";

import { env } from "@/env";
import { dispatchApiEffects } from "@/lib/api/effects";
import { readFeeMetadata } from "@/lib/billing-sync/fee-metadata";
import { paygFeeOfPayment } from "@/lib/pay-as-you-go/payg-fee-analytics";
import { queueStoreLifecycleEvent } from "@/lib/product-analytics/lifecycle-events";
import { captureStripeAccountMigrationSwitchFailed } from "@/lib/product-analytics/stripe-account-migration";
import { isStoreConnectedAccount } from "@/lib/stripe/connected-accounts";

import { handleChargeDispute } from "./charge-dispute";
import { handleChargeRefunded, handleRefundUpdated, stripeChargeRefund } from "./charge-refund";
import { alertIfAccountUnreachable, connectedAccountVerdict } from "./connected-account";
import { type DepositEventDeps, handleDepositEvent } from "./deposit-events";
import { failedAttemptBinding, failedAttemptReservationId } from "./failed-attempt-binding";
import { matchesDeploymentMode } from "./matches-deployment-mode";
import { handlePaymentFailure } from "./payment-failure";
import { describeWebhookError } from "./webhook-error";

// ===== TYPE DEFINITIONS =====
// Define explicit type for reservation with relations to ensure proper typing
// Only includes fields we actually use in webhook handlers

type ReservationStore = {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  stripeAccountId: string | null;
  discordWebhookUrl: string | null;
  ownerPhone: string | null;
  notificationSettings: NotificationSettings | null;
  settings: StoreSettings | null;
};

type ReservationCustomer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
};

type ReservationWithRelations = {
  id: string;
  number: string;
  storeId: string;
  customerId: string | null;
  status: string;
  source: string | null;
  startDate: Date;
  endDate: Date;
  totalAmount: string;
  depositAmount: string | null;
  depositStatus: string | null;
  /** Frozen at creation; null on rows from before it existed. */
  currency: string | null;
  store: ReservationStore;
  customer: ReservationCustomer | null;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    unitPrice: string;
    totalPrice: string;
  }>;
};

/** What the deposit events run on: the app's database, Stripe, outbox and invoicing. */
const depositEventDeps: DepositEventDeps = {
  ...depositHoldDeps,
  generateInvoice: (capturePaymentId) =>
    tryGenerateInvoiceForPayment(capturePaymentId, "stripe_deposit_captured_webhook"),
};

// ===== VALIDATION HELPERS =====
// Validates Stripe metadata to prevent manipulation attacks

/**
 * Validates that the connected account is the one heard about the event's
 * checkout session: the account its payment row records, or the store's
 * connected account when the row records none or the session has no row
 * (`checkoutSessionAccount`). Prevents attacks where metadata is manipulated.
 */
async function validateConnectedAccountForReservation(
  reservationId: string,
  connectedAccountId: string,
  eventType: string,
  {
    recordedAccountId = null,
    logDetails = {},
  }: {
    recordedAccountId?: string | null;
    logDetails?: Record<string, unknown>;
  } = {},
): Promise<{ valid: boolean; reservation?: ReservationWithRelations }> {
  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: {
      store: true,
      customer: true,
      items: true,
    },
  });

  if (!reservation) {
    log.error({
      stripeWebhook: { event: eventType, issue: "reservation_not_found", reservationId },
    });
    return { valid: false };
  }

  const sessionAccount = checkoutSessionAccount({
    recordedAccountId,
    storeAccountId: reservation.store.stripeAccountId,
  });
  if (connectedAccountId !== sessionAccount) {
    log.error({
      stripeWebhook: {
        event: eventType,
        issue: "connected_account_mismatch",
        expected: sessionAccount,
        received: connectedAccountId,
        reservationId,
        ...logDetails,
      },
    });
    return { valid: false };
  }

  // Type assertion safe: Drizzle returns matching structure from 'with' clause
  return { valid: true, reservation: reservation as ReservationWithRelations };
}

/**
 * Webhook handler for Stripe Connect events
 * This handles payment events from connected accounts (rental payments and deposit holds)
 */
export async function POST(request: Request) {
  const body = await request.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  if (!env.STRIPE_CONNECT_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 });
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, env.STRIPE_CONNECT_WEBHOOK_SECRET);
  } catch (err) {
    log.error({
      stripeWebhook: { issue: "signature_verification_failed", ...describeWebhookError(err) },
    });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Get connected account ID from event
  const connectedAccountId = event.account;

  // An event of the other mode than the deployment's key is refused before any
  // handler, whatever its type: logged with the id of its object, nothing written,
  // answered 2xx so that Stripe does not send it again.
  if (!matchesDeploymentMode({ livemode: event.livemode, secretKey: env.STRIPE_SECRET_KEY })) {
    const object = event.data.object;
    const objectId = "id" in object ? object.id : undefined;
    log.error({
      stripeWebhook: {
        event: event.type,
        issue: "livemode_mismatch",
        stripeEventId: event.id,
        ...(typeof objectId === "string" && { objectId }),
        ...(connectedAccountId && { accountId: connectedAccountId }),
        livemode: event.livemode,
      },
    });
    return NextResponse.json({ received: true });
  }

  // Whether Louez acts on the event's account, from its own rows alone, before
  // the handler runs (`connectedAccountVerdict`). Nothing Stripe answers makes
  // the route acknowledge an event: a handler's failure answers 5xx below.
  let accountOwner: { readonly storeId: string } | null = null;
  const mayAct = async () => {
    const verdict = await connectedAccountVerdict({
      id: event.id,
      type: event.type,
      accountId: connectedAccountId,
    });
    if (verdict.act) accountOwner = verdict.owner;
    return verdict.act;
  };

  try {
    switch (event.type) {
      // Checkout events
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (await mayAct()) await handleCheckoutCompleted(session, connectedAccountId);
        break;
      }

      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (await mayAct()) await handleCheckoutExpired(session, connectedAccountId);
        break;
      }

      // Deposit authorization hold events: `handleDepositEvent` ignores a
      // PaymentIntent that is not a deposit hold's.
      case "payment_intent.amount_capturable_updated":
      case "payment_intent.canceled":
      case "payment_intent.succeeded": {
        const deposit = {
          type: event.type,
          stripeEventId: event.id,
          accountId: connectedAccountId,
          paymentIntent: event.data.object,
        };
        if (await mayAct()) await handleDepositEvent(deposit, depositEventDeps);
        break;
      }

      case "payment_intent.payment_failed": {
        if (await mayAct()) {
          await handlePaymentFailed(event, event.data.object, connectedAccountId);
        }
        break;
      }

      // Refund events
      case "charge.refunded": {
        if (await mayAct()) {
          await handleChargeRefunded(
            event.data.object,
            connectedAccountId,
            stripeChargeRefund,
            dispatchApiEffects,
          );
        }
        break;
      }

      // A refund whose status changed after Stripe made it: pending to succeeded,
      // failed or canceled, or succeeded then failed. Each is handled only when enabled
      // on the Connect webhook endpoint; without them, the cron's lookup settles a
      // pending refund's operation.
      case "refund.failed":
      case "refund.updated":
      case "charge.refund.updated": {
        if (await mayAct()) {
          await handleRefundUpdated(
            event.data.object,
            connectedAccountId,
            stripeChargeRefund,
            dispatchApiEffects,
          );
        }
        break;
      }

      // Dispute / chargeback. Stripe only sends the events enabled on the Connect
      // webhook endpoint: all five must be on for the billing facts.
      case "charge.dispute.created":
      case "charge.dispute.updated":
      case "charge.dispute.closed":
      case "charge.dispute.funds_withdrawn":
      case "charge.dispute.funds_reinstated": {
        if (await mayAct()) {
          await handleChargeDispute({
            eventType: event.type,
            dispute: event.data.object,
            eventCreatedAt: new Date(event.created * 1000),
            connectedAccountId,
          });
        }
        break;
      }

      // Account events
      case "account.updated":
        await handleAccountUpdated(event.data.object as Stripe.Account);
        break;

      // A connected account disconnected from the platform — stop charging it.
      case "account.application.deauthorized":
        await handleAccountDeauthorized(connectedAccountId);
        break;

      default:
        log.info({ stripeWebhook: { event: event.type, issue: "unhandled_event_type" } });
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    // Every failure, whatever Stripe answered: Stripe delivers the event again.
    log.error({
      stripeWebhook: {
        event: event.type,
        issue: "handler_failed",
        stripeEventId: event.id,
        ...(connectedAccountId && { accountId: connectedAccountId }),
        ...describeWebhookError(error),
      },
    });
    await alertIfAccountUnreachable(
      { id: event.id, type: event.type, accountId: connectedAccountId, owner: accountOwner },
      error,
    );
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
}

async function handleCheckoutCompleted(
  session: Stripe.Checkout.Session,
  connectedAccountId?: string,
) {
  // Only handle payment mode (not subscription)
  if (session.mode !== "payment") return;

  const reservationId = session.metadata?.reservationId;
  if (!reservationId) {
    log.error({
      stripeWebhook: { event: "checkout.session.completed", issue: "missing_reservation_id" },
    });
    return;
  }

  // SECURITY: Validate reservationId format (nanoid 21 chars)
  if (reservationId.length !== 21) {
    log.error({
      stripeWebhook: {
        event: "checkout.session.completed",
        issue: "invalid_reservation_id",
        reservationId,
      },
    });
    return;
  }

  // Check idempotence: if payment already completed for this session, the
  // payment/confirmation work is skipped below — but pay-as-you-go usage is still
  // recorded first, because the storefront success page can complete the payment
  // without doing PAYG metering (it would otherwise leave the at-source commission
  // untracked).
  const existingPayment = await db.query.payments.findFirst({
    where: eq(payments.checkoutSessionId, session.id),
  });

  // Get reservation with store, customer, and items for notifications
  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: {
      store: true,
      customer: true,
      items: true,
    },
  });

  if (!reservation) {
    log.error({
      stripeWebhook: {
        event: "checkout.session.completed",
        issue: "reservation_not_found",
        reservationId,
      },
    });
    return;
  }

  // The account heard about the session: the one its payment row of this
  // reservation records, the account Louez created the session on, else the
  // store's connected account (`checkoutSessionAccount`). A session with such a
  // row is heard from the account that sends its event, so the event names it. An
  // extension's session has no row before it is paid: its attempt records the account
  // it was created on, which the store may have left since (`extensionSessionAccount`).
  const sessionRow =
    existingPayment?.reservationId === reservationId && isSessionCreationRow(existingPayment)
      ? existingPayment
      : null;
  if (sessionRow && !connectedAccountId) {
    log.error({
      stripeWebhook: {
        event: "checkout.session.completed",
        issue: "connected_account_missing",
        reservationId,
        sessionId: session.id,
      },
    });
    return;
  }
  const extensionId = session.metadata?.extensionId;
  const sessionAccount = extensionId
    ? await extensionSessionAccount({
        reservationId,
        extensionId,
        sessionId: session.id,
        storeAccountId: reservation.store.stripeAccountId,
      })
    : checkoutSessionAccount({
        recordedAccountId: sessionRow?.stripeAccountId ?? null,
        storeAccountId: reservation.store.stripeAccountId,
      });
  if (connectedAccountId && connectedAccountId !== sessionAccount) {
    log.error({
      stripeWebhook: {
        event: "checkout.session.completed",
        issue: "connected_account_mismatch",
        expected: sessionAccount,
        received: connectedAccountId,
        reservationId,
        sessionId: session.id,
      },
    });
    return;
  }

  // If reservation is already confirmed (e.g., by success page), skip
  if (reservation.status !== "pending") {
    log.info({
      stripeWebhook: {
        event: "checkout.session.completed",
        issue: "reservation_not_pending",
        reservationId,
        status: reservation.status,
      },
    });
  }

  // Resolve the store's billing mode up front (reused for pay-as-you-go metering).
  const billing = await getStoreBilling(reservation.store.id);
  const isPayAsYouGoStore = billing.billingMode === "pay_as_you_go";

  // Even when the payment was already completed (e.g. by the success page) all stores
  // fall through to retrieve the PaymentIntent and record the platform fees skimmed at
  // source — the success page does not do platform metering. The notification work is
  // skipped further below once those fees are recorded.

  // Get payment intent details and extract customer/payment method
  let paymentIntentId: string | null = null;
  let chargeId: string | null = null;
  // Stripe's time of the charge: a payment's paidAt, so its month is the charge's.
  let chargeCreatedAt: Date | null = null;
  let paymentIntentMetadata: Record<string, string> | null = null;
  let stripeCustomerId: string | null = null;
  let stripePaymentMethodId: string | null = null;
  // Platform fee skimmed from this charge (cents), its id, and the breakdown carried
  // in the PaymentIntent metadata (the pay-as-you-go reservation commission).
  let applicationFeeCollectedCents = 0;
  let applicationFeeId: string | null = null;
  let feeBreakdown = {
    reservationFeeCents: 0,
    marketplaceFeeCents: 0,
    hasBreakdown: false,
  };
  // The read's failure, kept as the cause of the abort below.
  let paymentIntentRetrieveFailed: unknown = null;

  if (session.payment_intent && connectedAccountId) {
    try {
      const paymentIntent = await stripe.paymentIntents.retrieve(
        session.payment_intent as string,
        { expand: ["latest_charge"] },
        { stripeAccount: connectedAccountId },
      );
      paymentIntentId = paymentIntent.id;
      stripeCustomerId = paymentIntent.customer as string | null;
      stripePaymentMethodId = paymentIntent.payment_method as string | null;
      applicationFeeCollectedCents = paymentIntent.application_fee_amount ?? 0;
      feeBreakdown = parseFeeMetadata(paymentIntent.metadata);
      paymentIntentMetadata = paymentIntent.metadata;

      const latestCharge = paymentIntent.latest_charge;
      if (latestCharge && typeof latestCharge === "object") {
        chargeId = latestCharge.id;
        chargeCreatedAt = new Date(latestCharge.created * 1000);
        applicationFeeId = (latestCharge.application_fee as string | null) ?? null;
      } else {
        chargeId = (latestCharge as string | null) ?? null;
      }
    } catch (error) {
      log.error({
        stripeWebhook: {
          event: "checkout.session.completed",
          issue: "payment_intent_retrieve_failed",
          reservationId,
          ...describeWebhookError(error),
        },
      });
      paymentIntentRetrieveFailed = error;
    }
  }

  // We MUST know the application fee that was collected at source before committing,
  // otherwise platform fees would be dropped (or a PAYG rental misclassified as manual
  // and billed a second time at month-end). If the retrieve failed, abort so Stripe
  // retries the webhook (nothing has been committed yet — the payment is still pending).
  if (session.payment_intent && paymentIntentRetrieveFailed !== null) {
    throw new Error(
      `PaymentIntent retrieve failed for reservation ${reservationId}; aborting so Stripe retries`,
      { cause: paymentIntentRetrieveFailed },
    );
  }

  // If we don't have customer from payment intent, get from session
  if (!stripeCustomerId && session.customer) {
    stripeCustomerId = session.customer as string;
  }

  const currency = session.currency?.toUpperCase() || "EUR";
  const depositAmount = Number(reservation.depositAmount) || 0;

  // Determine deposit status based on whether there's a deposit and card was saved
  let newDepositStatus: "none" | "card_saved" | "pending" = "none";
  if (depositAmount > 0) {
    // If we have both customer and payment method, card is saved. A store that takes its
    // deposits elsewhere asks for this one there.
    newDepositStatus =
      stripeCustomerId && stripePaymentMethodId && !reservation.store.depositProcessor
        ? "card_saved"
        : "pending";
  }

  const paidAt = new Date();

  // Record the pay-as-you-go reservation commission skimmed from this charge BEFORE the
  // payment is marked completed, so a transient failure aborts the webhook (Stripe retries
  // with the payment still pending) instead of silently dropping it. Idempotent per
  // reservation. recordReservationFee itself waives the fee (source='free') when the store
  // still has welcome-allowance credits.
  if (paymentIntentId && isPayAsYouGoStore) {
    // New PaymentIntents carry the exact reservation commission in metadata (recorded
    // verbatim — no recompute drift). For a legacy/missing breakdown with a positive
    // application fee (deploy seam / stripped metadata), the whole application fee was the
    // reservation commission.
    let reservationFeeCents = feeBreakdown.reservationFeeCents;
    if (!feeBreakdown.hasBreakdown && applicationFeeCollectedCents > 0) {
      reservationFeeCents = applicationFeeCollectedCents;
      log.warn({
        payg: {
          event: "fee_breakdown_metadata_missing",
          reservationId,
          paymentIntentId,
          applicationFeeCollectedCents,
        },
      });
    }

    const collectedAtSource = reservationFeeCents > 0;
    await recordReservationFee({
      storeId: reservation.store.id,
      reservationId,
      source: collectedAtSource ? "online" : "manual",
      collectedAmountCents: reservationFeeCents,
      currency,
      paymentId: existingPayment?.id ?? null,
      stripePaymentIntentId: paymentIntentId,
      stripeApplicationFeeId: applicationFeeId,
      at: paidAt,
      billing,
    });
  }

  if (paymentIntentId && reservation.source === "marketplace") {
    const marketplaceCollectedAtSource = feeBreakdown.marketplaceFeeCents >= 100;
    await recordMarketplaceFee({
      storeId: reservation.store.id,
      reservationId,
      source: marketplaceCollectedAtSource ? "online" : "manual",
      collectedAmountCents: feeBreakdown.marketplaceFeeCents,
      currency,
      paymentId: existingPayment?.id ?? null,
      stripePaymentIntentId: paymentIntentId,
      stripeApplicationFeeId: applicationFeeId,
      at: paidAt,
    });
  }

  // Referral Program: a Referred Store's first qualifying online payment unlocks the
  // Referrer Reward. Runs for EVERY online checkout, not only pay-as-you-go referred
  // stores — a referred store may have switched to a subscription before its first sale,
  // and the reward must still fire. Idempotent (one reward per referred store) and safe
  // against the success-page/webhook double-processing. Best-effort: never block payment
  // confirmation on the reward (a transient failure forfeits this one reward; there is no
  // backfill job yet, so a future reconciliation sweep is the proper recovery).
  if (reservation.store.referredByStoreId) {
    try {
      await maybeGrantReferrerReward({
        referredStore: {
          id: reservation.store.id,
          name: reservation.store.name,
          referredByStoreId: reservation.store.referredByStoreId,
          referredByUserId: reservation.store.referredByUserId,
        },
        qualifyingAmountCents: session.amount_total ?? 0,
        currency,
        reservationId,
        paymentId: existingPayment?.id ?? null,
        stripePaymentIntentId: paymentIntentId,
        stripeChargeId: chargeId,
        at: paidAt,
      });
    } catch (error) {
      log.error({
        referral: {
          event: "referrer_reward_grant_failed",
          reservationId,
          ...describeWebhookError(error),
        },
      });
    }
  }

  // The pay-as-you-go commission of this charge, on the store owner, from the fee facts
  // the payment was created with, whoever bills the store (Louez's legacy metering or
  // the billing service) and whatever its billing mode is now. Keyed on the
  // PaymentIntent, at Stripe's time of the charge (or of the session): the webhook's
  // redeliveries count it once. An extension's payment takes its own commission too.
  const paygFee = paygFeeOfPayment({
    feeFacts: readFeeMetadata(paymentIntentMetadata),
    applicationFeeCents: applicationFeeCollectedCents,
    isPayAsYouGoStore,
  });
  if (paymentIntentId && paygFee) {
    dispatchApiEffects(
      await queueStoreLifecycleEvent({
        storeId: reservation.store.id,
        event: "payg_fee_charged",
        properties: {
          reservation_id: reservationId,
          fee_cents: paygFee.feeCents,
          currency,
          collection: "application_fee",
          application_fee_cents: applicationFeeCollectedCents,
          payment_amount_cents: session.amount_total ?? null,
          policy_scope: paygFee.policyScope,
        },
        dedupKey: `payg_fee_charged:${paymentIntentId}`,
        occurredAt: chargeCreatedAt ?? new Date(session.created * 1000),
      }),
    );
  }

  // Claim → confirm → effects, shared with the customer's return from Stripe
  // (lib/reservations/complete-checkout-payment.ts). Idempotent per session.
  if (extensionId) {
    await completeExtensionPayment(session, connectedAccountId);
    return;
  }

  const completion = await completeCheckoutPayment({
    source: "webhook",
    reservationId,
    stripe: {
      sessionId: session.id,
      amountTotalCents: session.amount_total || 0,
      currency,
      paymentIntentId,
      chargeId,
      chargeCreatedAt,
      stripeCustomerId,
      stripePaymentMethodId,
      stripeAccountId: connectedAccountId ?? null,
      paymentIntentMetadata,
      sessionMetadata: session.metadata,
    },
    paymentRequestId: session.metadata?.paymentRequestId ?? null,
    analytics: {
      is_pay_as_you_go_store: isPayAsYouGoStore,
      application_fee_collected_cents: applicationFeeCollectedCents,
      reservation_fee_cents: feeBreakdown.reservationFeeCents,
    },
  });

  log.info({
    stripeWebhook: {
      event: "checkout_session_completed",
      reservationId,
      status: completion.status,
      ...(completion.status === "completed" && {
        claimed: completion.claimed,
        reservationConfirmed: completion.reservationConfirmed,
        depositStatus: newDepositStatus,
      }),
    },
  });
}

/**
 * An expired Checkout Session acts on the payment row its session id names, on
 * that payment's reservation, sent by the account that row records, and on
 * nothing else. The session id is the binding: Louez stored it, with the
 * account it created the session on, on the row when it created the session. A
 * row that records no account is heard from its store's connected account. An
 * event whose reservation or account does not agree with that row is logged
 * and nothing is written; it is answered 2xx, as Stripe would only send it again.
 */
async function handleCheckoutExpired(
  session: Stripe.Checkout.Session,
  connectedAccountId: string | undefined,
) {
  // An extension's session, or one that names no reservation, is not this
  // handler's: it returns as before the binding.
  if (session.metadata?.extensionId) return;
  const namedReservationId = session.metadata?.reservationId;
  if (!namedReservationId) return;

  const existingPayment = await db.query.payments.findFirst({
    where: eq(payments.checkoutSessionId, session.id),
  });
  // The event must say which account sent it: the account its payment row
  // records, or, for a session with no payment row (a payment request's session
  // created before the rental's gate wrote one), the account of the store whose
  // reservation its metadata names.
  if (!connectedAccountId) {
    log.error({
      stripeWebhook: {
        event: "checkout.session.expired",
        issue: "connected_account_missing",
        sessionId: session.id,
      },
    });
    return;
  }
  const reservationId = existingPayment?.reservationId ?? namedReservationId;

  if (namedReservationId !== reservationId) {
    log.error({
      stripeWebhook: {
        event: "checkout.session.expired",
        issue: "reservation_mismatch",
        sessionId: session.id,
        expected: reservationId,
        received: namedReservationId,
      },
    });
    return;
  }

  const { valid } = await validateConnectedAccountForReservation(
    reservationId,
    connectedAccountId,
    "checkout.session.expired",
    {
      recordedAccountId:
        existingPayment && isSessionCreationRow(existingPayment)
          ? existingPayment.stripeAccountId
          : null,
      logDetails: { sessionId: session.id },
    },
  );
  if (!valid) return;

  // The session's row is marked settled, pending or replaced alike. A row still pending
  // is a payment this session has not settled: the customer never paid. The
  // checkout's expiry is recorded by the delivery whose update moves the row out
  // of pending: another delivery of the event, even a concurrent one, finds the
  // row cancelled under its lock and records nothing. A resumed checkout cancels
  // its old session's row before it expires that session at Stripe
  // (lib/reservations/payment-session.ts), so that session's expiry finds the row
  // no longer pending: it marks it, and records nothing else.
  const recordedNow =
    existingPayment !== undefined &&
    (await recordCheckoutSessionExpiry({ reservationId, paymentId: existingPayment.id, session }));
  // The checkout is abandoned when this session's expiry is recorded, by this
  // delivery or by an earlier one whose cancellation of the reservation did not
  // finish: every delivery asks for it, and the entry, idempotent, cancels a
  // reservation still pending with no other open or paid rental payment.
  const abandoned =
    existingPayment !== undefined &&
    (recordedNow || (await hasExpiredLine(db, reservationId, session.id)));

  // A payment request's session that no payment row names (one created before the
  // rental's gate wrote its pending row, `rental-session-gate.ts`, or one the gate
  // created and expired without handing it out): its line, which tells the store
  // why no money came, is written once per session. Under
  // the reservation's lock, a second delivery of the event, even a concurrent
  // one, finds the line its session id names and writes nothing.
  if (!existingPayment && session.metadata?.paymentRequestId) {
    await db.transaction(async (tx) => {
      if (!(await lockReservationRow(tx, reservationId))) return;
      if (!(await hasExpiredLine(tx, reservationId, session.id))) {
        await tx
          .insert(reservationActivity)
          .values(checkoutSessionExpiredLine(reservationId, session));
      }
    });
  }

  // A marketplace booking's attempt fails with the expiry of its own open
  // checkout only: the expiry recorded on a row this delivery, or an earlier one
  // whose line names the session, moved out of pending. A session another
  // attempt replaced (its row cancelled before its expiry), a session no row
  // names and a payment request's session fail nothing: the booking's checkout
  // may still be paid, or another attempt opened since.
  // The service itself leaves a booking for which money may be, or has been,
  // taken (`payment_in_progress`): its own completion or later expiry settles it.
  if (abandoned && existingPayment?.origin !== "payment_request") {
    const failure = await failMarketplaceBookingAttempt(reservationId, runReservationEffects);
    if (failure === "payment_in_progress") {
      log.info({
        stripeWebhook: {
          event: "checkout.session.expired",
          issue: "marketplace_attempt_payment_in_progress",
          reservationId,
          sessionId: session.id,
        },
      });
    }
  }

  // The flow is a hint of the metadata, not an identifier: it only chooses
  // whether the entry is asked about this payment's own reservation, which
  // cancels nothing but an unpaid online checkout.
  const reservationCancelled =
    abandoned && session.metadata?.checkoutFlow === "storefront_checkout"
      ? await changeSystemReservationStatus(
          { reason: "checkout_abandoned", reservationId, checkoutSessionId: session.id },
          runReservationEffects,
        )
      : false;

  log.info({
    stripeWebhook: {
      event: "checkout.session.expired",
      reservationId,
      sessionId: session.id,
      reservationCancelled,
    },
  });
}

/**
 * A failed payment attempt adds its line and its alert, and changes nothing else:
 * the Checkout Session stays open for another try, and its completion or its expiry
 * settles the payment, the booking and a marketplace attempt. The route has refused
 * an event of the other mode; this one acts from the account that sent it, on the
 * reservation of the payment rows that record its PaymentIntent, or the one it names
 * when no row does. A PaymentIntent a `deposit_hold` row records, or one no row records
 * whose event states a deposit hold's, goes to the deposit events, which read it from
 * Stripe. An event that does not agree with those records is logged and nothing is
 * written; it is answered 2xx, as Stripe would only send it again.
 */
async function handlePaymentFailed(
  event: { readonly id: string },
  paymentIntent: Stripe.PaymentIntent,
  connectedAccountId: string | undefined,
) {
  const namedReservationId = paymentIntent.metadata?.reservationId;
  const refuse = (issue: string, details: Record<string, unknown> = {}) => {
    log.error({
      stripeWebhook: {
        event: "payment_failed",
        issue,
        stripeEventId: event.id,
        paymentIntentId: paymentIntent.id,
        ...(connectedAccountId && { accountId: connectedAccountId }),
        ...(namedReservationId !== undefined && { namedReservationId }),
        ...details,
      },
    });
  };

  // The sending account comes first: it holds for a deposit hold's failed attempt too.
  if (!connectedAccountId) {
    refuse("connected_account_missing");
    return;
  }

  // The payment rows that record the PaymentIntent, of any reservation and any
  // type: a row's type decides the route.
  const recorded = await db
    .select({ reservationId: payments.reservationId, type: payments.type })
    .from(payments)
    .where(eq(payments.stripePaymentIntentId, paymentIntent.id));
  const hold = recorded.find((row) => row.type === "deposit_hold");
  if (hold || (recorded.length === 0 && paymentIntent.metadata?.type === "deposit_hold")) {
    await handleDepositEvent(
      {
        type: "payment_intent.payment_failed",
        stripeEventId: event.id,
        accountId: connectedAccountId,
        paymentIntent,
        recordedReservationId: hold?.reservationId ?? null,
      },
      depositEventDeps,
    );
    return;
  }

  const recordedReservationIds = recorded.map((row) => row.reservationId);
  const reservationId = failedAttemptReservationId({ recordedReservationIds, namedReservationId });
  const reservation = reservationId
    ? await db.query.reservations.findFirst({
        where: eq(reservations.id, reservationId),
        with: { store: true, customer: true },
      })
    : undefined;
  const binding = failedAttemptBinding({
    accountId: connectedAccountId,
    namedReservationId,
    recordedReservationIds,
    reservation: reservation ?? null,
    // The account the store holds, or one it left: an attempt on the account the
    // store just moved from is still its own.
    accountOfStore: reservation
      ? await isStoreConnectedAccount(reservation.storeId, connectedAccountId)
      : false,
  });
  if (!binding.ok) {
    refuse(binding.issue, {
      recordedReservationIds,
      ...(reservationId !== undefined && { readReservationId: reservationId }),
      ...(reservation && { storeAccountId: reservation.store.stripeAccountId }),
    });
    return;
  }

  await handlePaymentFailure({
    kind: "rental",
    reservation: binding.reservation,
    stripeEventId: event.id,
    paymentIntent,
  });
}

/**
 * Stripe's word on a connected account, for each store it belongs to, by what it is to
 * that store (`findConnectAccounts`): stores of one merchant may share an account. A
 * store's active account: the store keeps whether it takes charges and finished its
 * onboarding. The account a store is onboarding to replace it: once Stripe enables its
 * charges, it becomes the store's active account (`completeAccountMigration`); before,
 * nothing changes and the active account keeps taking payments. An account the store
 * left, or gave up: nothing of the store changes.
 */
async function handleAccountUpdated(account: Stripe.Account) {
  const known = await findConnectAccounts(account.id);
  if (known.length === 0) {
    log.info({
      stripeWebhook: { event: "account.updated", issue: "store_not_found", accountId: account.id },
    });
    return;
  }
  for (const { storeId, status } of known) {
    if (status === "onboarding") await completeAccountMigration(storeId, account);
    else if (status === "active") await updateActiveAccount(storeId, account);
    else {
      log.info({
        stripeWebhook: {
          event: "account.updated",
          issue: "account_not_active",
          storeId,
          accountId: account.id,
          accountStatus: status,
        },
      });
    }
  }
}

/**
 * The store's active account, as Stripe states it now. Written, and followed by the
 * handoff's completion and the platform's notification, only while the account is
 * still the store's and Stripe has not said the platform lost access to it: a store
 * that moved to another account meanwhile keeps that one's, and an event older than a
 * deauthorization never lets the store charge again.
 */
async function updateActiveAccount(storeId: string, account: Stripe.Account) {
  const store = await db.query.stores.findFirst({ where: eq(stores.id, storeId) });
  if (!store) return;

  // Update store with latest status
  const chargesEnabled = account.charges_enabled ?? false;
  const detailsSubmitted = account.details_submitted ?? false;

  // The first write that finds charges enabled queues `stripe_connect_completed`.
  const write = await writeActiveAccountColumns(store.id, account.id, {
    stripeChargesEnabled: chargesEnabled,
    stripeOnboardingComplete: chargesEnabled && detailsSubmitted,
  });
  if (!write.written) {
    log.info({
      stripeWebhook: {
        event: "account.updated",
        issue: "account_not_active",
        storeId: store.id,
        accountId: account.id,
      },
    });
    return;
  }
  dispatchApiEffects(write.effectIds);
  // The user finished Stripe's form: a handoff an agent gave them for it is done.
  if (detailsSubmitted) await completeActiveHandoff(store.id, "stripe_connect_onboarding");

  // Platform admin notification (only on first successful onboarding)
  if (chargesEnabled && detailsSubmitted && !store.stripeOnboardingComplete) {
    notifyStripeConnected({
      id: store.id,
      name: store.name,
      slug: store.slug,
    }).catch(() => {});
  }

  log.info({
    stripeWebhook: {
      event: "account.updated",
      storeId: store.id,
      chargesEnabled,
      detailsSubmitted,
    },
  });
}

/**
 * The account a store is onboarding to replace its active one: it becomes the store's
 * active account once Stripe enables its charges, in one transaction
 * (`completeConnectAccountMigration`). Stripe may deliver an account's events out of
 * order: an event that says its charges are enabled is checked against the account as
 * Stripe holds it now, which alone decides. A failure is logged and thrown: the route
 * answers 5xx, nothing was written, the active account still takes payments, and
 * Stripe sends the event again.
 */
async function completeAccountMigration(storeId: string, account: Stripe.Account) {
  const notEnabled = (detailsSubmitted: boolean, stale: boolean) =>
    log.info({
      stripeWebhook: {
        event: "account.updated",
        issue: "migration_charges_not_enabled",
        storeId,
        accountId: account.id,
        detailsSubmitted,
        ...(stale && { staleEvent: true }),
      },
    });
  if (!readAccountStatus(account).chargesEnabled) {
    notEnabled(account.details_submitted ?? false, false);
    return;
  }
  let status: ReturnType<typeof readAccountStatus>;
  try {
    status = readAccountStatus(await stripe.accounts.retrieve(account.id));
  } catch (error) {
    log.error({
      stripeWebhook: {
        event: "account.updated",
        issue: "migration_failed",
        reason_code: "account_read_failed",
        storeId,
        accountId: account.id,
        ...describeWebhookError(error),
      },
    });
    throw error;
  }
  if (!status.chargesEnabled) {
    notEnabled(status.detailsSubmitted, true);
    return;
  }
  let completion: Awaited<ReturnType<typeof completeConnectAccountMigration>>;
  try {
    completion = await completeConnectAccountMigration({ storeId, accountId: account.id, status });
  } catch (error) {
    log.error({
      stripeWebhook: {
        event: "account.updated",
        issue: "migration_failed",
        reason_code: "account_switch_failed",
        storeId,
        accountId: account.id,
        ...describeWebhookError(error),
      },
    });
    await captureStripeAccountMigrationSwitchFailed({ storeId, error });
    throw error;
  }
  // The owner's e-mail and the completed event, queued by the switch: sent once, whether
  // this event or the return from Stripe's onboarding switched.
  if (completion.switched) dispatchApiEffects(completion.effectIds);
  log.info({
    stripeWebhook: {
      event: "account.updated",
      issue: completion.switched ? "migration_completed" : "migration_not_switched",
      storeId,
      accountId: account.id,
      ...(completion.switched
        ? {
            previousAccountId: completion.previousAccountId,
            payoutsEnabled: completion.payoutsEnabled,
          }
        : { reason: "reason" in completion ? completion.reason : "already_active" }),
    },
  });
}

/**
 * A connected account disconnected the platform integration, for each store it belongs
 * to (`recordConnectAccountDeauthorized`). A store's active account stops taking
 * charges, so no new payment is attempted against an account Louez can no longer act
 * on; its id is kept for audit, an account the store was onboarding to replace it is
 * given up, and a new onboarding replaces it. An account a store was onboarding is
 * given up; one it left keeps its status. A store's active account is untouched by
 * either.
 */
async function handleAccountDeauthorized(connectedAccountId?: string) {
  if (!connectedAccountId) {
    log.warn({
      stripeWebhook: { event: "account.application.deauthorized", issue: "missing_account_id" },
    });
    return;
  }
  const deauthorized = await recordConnectAccountDeauthorized(connectedAccountId);
  if (deauthorized.length === 0) {
    log.info({
      stripeWebhook: {
        event: "account.application.deauthorized",
        issue: "store_not_found",
        accountId: connectedAccountId,
      },
    });
    return;
  }
  for (const { storeId, status } of deauthorized) {
    log.warn({
      stripeWebhook: {
        event: "account.application.deauthorized",
        storeId,
        accountId: connectedAccountId,
        accountStatus: status,
      },
    });
  }
}
