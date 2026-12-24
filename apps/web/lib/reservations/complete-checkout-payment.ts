import {
  confirmPaidReservation,
  type PaidConfirmationDepositStatus,
  type PaidConfirmationInput,
} from "@louez/api/services/payment-reservation-status";
import { ReservationInventoryError } from "@louez/api/services/reservation-inventory";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import { validateReservationContract, confirmMarketplaceBookingAttempt } from "@louez/api/services";
import { ConsumableStockError, db, toWholeSeconds } from "@louez/db";
import { payments, paymentRequests, reservationActivity, reservations, stores } from "@louez/db";
import { isProcessorKey, type ProcessorKey } from "@louez/payments/manifests";

import { getEmailItemImageUrl } from "@/lib/email/util.email-item-image";
import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { readFeeMetadata } from "@/lib/billing-sync/fee-metadata";
import { reservationTotalsMinor } from "@/lib/billing-sync/money";
import {
  notifyPaymentReceived,
  notifyReservationConfirmed,
} from "@/lib/discord/platform-notifications";
import { log } from "@/lib/evlog";
import { markReservationForCalendarSync } from "@/lib/integrations/calendar/sync";
import { tryPrepareInitialInvoiceEmailDelivery } from "@/lib/invoicing/delivery";
import { tryGenerateInvoiceForPayment } from "@/lib/invoicing/service";
import { toReservationEmailDetails } from "@/lib/email/util.reservation-email-details";
import { dispatchCustomerNotification } from "@/lib/notifications/customer-dispatcher";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import {
  captureProductServerEvent,
  toAnalyticsAmountCents,
} from "@/lib/product-analytics/analytics";
import { productAnalyticsEvents } from "@/lib/product-analytics/analytics-events";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { readProcessorCheckout } from "@/lib/payments/processor-checkout";
import { fromStripeCents, getCheckoutSession } from "@/lib/stripe";
import { stripe } from "@/lib/stripe/client";
import {
  claimCompletedCheckoutPayment,
  paymentInsuranceShareMinor,
} from "@/lib/stripe/payment-completion";
import { reservationChannelAnalyticsProperties } from "@/lib/util.sales-channel";
import { evaluateReservationRules } from "@louez/utils";

import { checkoutSessionAccount, isSessionCreationRow } from "./checkout-session-account";

export type CheckoutPaymentCompletionSource = "webhook" | "return";

/**
 * What the session tells us: a Stripe Checkout Session with its PaymentIntent, or the page
 * of the store's own processor, which has none of Stripe's fields.
 */
export interface CheckoutPaymentDetails {
  sessionId: string;
  /** The processor the customer paid on, and the payment's id there; null on Stripe Connect. */
  processor: { key: ProcessorKey; paymentId: string } | null;
  amountTotalCents: number;
  /** Upper-case ISO currency. */
  currency: string;
  paymentIntentId: string | null;
  chargeId: string | null;
  /** The charge's `created` time, when the PaymentIntent was read with its charge. */
  chargeCreatedAt: Date | null;
  stripeCustomerId: string | null;
  stripePaymentMethodId: string | null;
  /** The connected account the session was created on. */
  stripeAccountId: string | null;
  /** The PaymentIntent's metadata: older sessions put the fee keys only there. */
  paymentIntentMetadata: Record<string, string> | null;
  sessionMetadata: Record<string, string> | null;
}

export type CompleteCheckoutPaymentInput =
  | {
      /** Customer landing back, or a session read as paid: it is fetched and checked here. */
      source: "return";
      storeId: string;
      reservationId: string;
      checkoutSessionId: string;
    }
  | {
      /** `checkout.session.completed`: the webhook already holds the session and PI. */
      source: "webhook";
      reservationId: string;
      stripe: Omit<CheckoutPaymentDetails, "processor">;
      /** Session created from a dashboard payment request, completed with the payment. */
      paymentRequestId?: string | null;
      /** Webhook-only analytics facts (platform fees, PAYG). */
      analytics?: Record<string, unknown>;
    };

export type CompleteCheckoutPaymentResult =
  | { status: "completed"; claimed: boolean; reservationConfirmed: boolean }
  | { status: "not_paid" }
  /** The processor did not say, or not yet: Louez asks it again (`settleProcessorSessions`). */
  | { status: "processing" }
  | { status: "not_found" }
  | { status: "payment_unavailable" };

export type ReservationRow = NonNullable<Awaited<ReturnType<typeof loadReservationForCompletion>>>;

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const loadReservationForCompletion = async (reservationId: string) =>
  db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: { store: true, customer: true, items: true },
  });

/**
 * The insurance share of a session created before fee metadata v4 carried it: a custom
 * payment request has none, everything else is rental money (billing fees.md §4).
 */
const insuranceShareAtClaim = async (
  reservation: ReservationRow,
  grossMinor: number,
  paymentRequestId: string | null,
): Promise<number | null> => {
  const request = paymentRequestId
    ? await db.query.paymentRequests.findFirst({
        where: and(
          eq(paymentRequests.id, paymentRequestId),
          eq(paymentRequests.storeId, reservation.storeId),
        ),
        columns: { type: true },
      })
    : undefined;
  return paymentInsuranceShareMinor(
    request?.type === "custom" ? "custom_request" : "rental",
    grossMinor,
    () =>
      reservationTotalsMinor({
        reservation,
        storeSettings: reservation.store.settings,
        items: reservation.items,
      }),
  );
};

/**
 * Confirm a paid pending reservation and consume its consumable stock, through
 * the payment's status service (packages/api), with the app's fee runner. Stock
 * that ran out between checkout and confirmation leaves the reservation
 * pending rather than failing the webhook or the customer's return: the
 * merchant restocks and confirms from the dashboard, or confirms it there
 * over the returnable stock (`allowOverbooking`) or past the turnover buffer
 * (`overrideTurnoverBuffer`), which no payment passes. Still busy, it throws.
 */
const confirmPaidReservationLoggingRefusal = async (
  params: PaidConfirmationInput,
  source: CheckoutPaymentCompletionSource,
): Promise<boolean> => {
  try {
    return await confirmPaidReservation(params, runReservationEffects);
  } catch (error) {
    if (error instanceof ReservationInventoryError) {
      log.error("checkout", `Inventory conflict on paid confirmation: ${params.reservationId}`);
      return false;
    }
    if (error instanceof ConsumableStockError) {
      log.error({
        checkout: {
          event: "consumable_stock_insufficient_on_confirmation",
          source,
          reservationId: params.reservationId,
          productId: error.productId,
          requestedQuantity: error.requestedQuantity,
          availableQuantity: error.availableQuantity,
        },
      });
      return false;
    }
    throw error;
  }
};

const toStoreInfo = (store: ReservationRow["store"]) => ({
  id: store.id,
  name: store.name,
  slug: store.slug,
});

const toAdminNotificationStore = (store: ReservationRow["store"]) => ({
  id: store.id,
  name: store.name,
  email: store.email,
  discordWebhookUrl: store.discordWebhookUrl,
  ownerPhone: store.ownerPhone,
  notificationSettings: store.notificationSettings,
  settings: store.settings,
});

const toNotificationReservation = (reservation: ReservationRow) => ({
  id: reservation.id,
  number: reservation.number,
  startDate: reservation.startDate,
  endDate: reservation.endDate,
  totalAmount: Number(reservation.totalAmount),
  // Its own currency, frozen when it was made; null for an older one, which states the store's.
  currency: reservation.currency,
});

const toNotificationCustomer = (customer: ReservationRow["customer"]) =>
  customer
    ? {
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        phone: customer.phone,
      }
    : undefined;

/**
 * The messages of a reservation its payment just confirmed: the owner's
 * notification, and the customer's confirmation with the documents its e-mail
 * attaches. Shared with the simulated payment of a test reservation
 * (lib/test-reservations/simulate-payment.ts).
 */
export const sendPaidConfirmationMessages = async (reservation: ReservationRow): Promise<void> => {
  const { store } = reservation;
  dispatchNotification("reservation_confirmed", {
    actor: "system",
    store: toAdminNotificationStore(store),
    reservation: toNotificationReservation(reservation),
    customer: toNotificationCustomer(reservation.customer),
  }).catch((error: unknown) => {
    log.error("checkout", `confirmation notification failed: ${describeError(error)}`);
  });

  if (!reservation.customer) return;
  const invoiceDelivery = await tryPrepareInitialInvoiceEmailDelivery(reservation.id);
  dispatchCustomerNotification("customer_reservation_confirmed", {
    store: {
      id: store.id,
      name: store.name,
      email: store.email,
      logoUrl: store.logoUrl,
      darkLogoUrl: store.darkLogoUrl,
      address: store.address,
      phone: store.phone,
      theme: store.theme,
      settings: store.settings,
      emailSettings: store.emailSettings,
      customerNotificationSettings: store.customerNotificationSettings,
    },
    customer: {
      id: reservation.customer.id,
      firstName: reservation.customer.firstName,
      lastName: reservation.customer.lastName,
      email: reservation.customer.email,
      phone: reservation.customer.phone,
    },
    reservation: {
      ...toNotificationReservation(reservation),
      ...toReservationEmailDetails(reservation),
    },
    items: reservation.items.map((item) => ({
      name: item.productSnapshot?.name || "Product",
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      totalPrice: Number(item.totalPrice),
      imageUrl: getEmailItemImageUrl(item.productSnapshot?.images?.[0]),
    })),
    reservationUrl: getStorefrontUrl(store.slug, `/account/reservations/${reservation.id}`),
    documentAttachments: invoiceDelivery.attachments,
    contractSignatureUrl: invoiceDelivery.contractSignatureUrl,
  }).catch((error: unknown) => {
    log.error("checkout", `customer confirmation dispatch failed: ${describeError(error)}`);
  });
};

/**
 * Claim → confirm → effects, once per (reservation, session) whichever path
 * arrives first. The claim is atomic under a row lock, so the webhook and the
 * customer's return can both run: only the claiming path emits the payment
 * effects, and only the confirming path emits the confirmation effects.
 */
const runCheckoutPaymentCompletion = async ({
  source,
  reservation,
  details,
  paymentRequestId,
  analytics,
}: {
  source: CheckoutPaymentCompletionSource;
  reservation: ReservationRow;
  details: CheckoutPaymentDetails;
  paymentRequestId?: string | null;
  analytics?: Record<string, unknown>;
}): Promise<CompleteCheckoutPaymentResult> => {
  const { store } = reservation;
  const reservationId = reservation.id;
  const statusBefore = reservation.status;
  const method = details.processor ? "online" : "stripe";
  const currency = details.currency;
  const totalAmount = fromStripeCents(details.amountTotalCents, currency);
  const depositAmount = Number(reservation.depositAmount) || 0;
  const depositStatus: PaidConfirmationDepositStatus =
    depositAmount > 0
      ? // A store that takes its deposits elsewhere asks for this one there.
        details.stripeCustomerId && details.stripePaymentMethodId && !store.depositProcessor
        ? "card_saved"
        : "pending"
      : "none";
  // Whole seconds, as the status change stores the `confirmed` row: MySQL would
  // round this one up, and the timeline would show the payment after it.
  const paidAt = toWholeSeconds(new Date());

  // v3 fee keys were written on the PaymentIntent only; v4 is on both.
  const feeFacts =
    readFeeMetadata(details.paymentIntentMetadata) ?? readFeeMetadata(details.sessionMetadata);
  const grossMinor = details.amountTotalCents;
  const insuranceShareMinor =
    feeFacts?.insuranceShareMinor ??
    (await insuranceShareAtClaim(reservation, grossMinor, paymentRequestId ?? null));

  const paymentClaim = await claimCompletedCheckoutPayment({
    reservationId,
    amount: totalAmount,
    currency,
    checkoutSessionId: details.sessionId,
    processor: details.processor,
    stripePaymentIntentId: details.paymentIntentId,
    stripeChargeId: details.chargeId,
    stripePaymentMethodId: details.stripePaymentMethodId,
    stripeAccountId: details.stripeAccountId,
    claimedAt: paidAt,
    // The charge time, so a payment made just before midnight stays in its month.
    paidAt: details.chargeCreatedAt ?? paidAt,
    grossMinor,
    insuranceShareMinor,
    origin: paymentRequestId
      ? "payment_request"
      : details.sessionMetadata?.checkoutFlow === "storefront_checkout"
        ? "checkout"
        : "customer_session",
    paymentRequestId: paymentRequestId ?? null,
    feeFacts,
  });

  // A payment given back in full since an earlier delivery (`refunded`) is no
  // longer the booking's: the replay leaves the contract, the marketplace
  // attempt, the invoice, the messages and the confirmation as they are. A
  // payment that stands (a partial refund netted included) finishes what an
  // earlier delivery left undone.
  if (!paymentClaim.stands) {
    log.info({
      checkout: {
        event: "payment_no_longer_held",
        source,
        reservationId,
        paymentId: paymentClaim.paymentId,
      },
    });
    return { status: "completed", claimed: false, reservationConfirmed: false };
  }

  await db.transaction((tx) =>
    validateReservationContract(tx, reservationId, reservation.storeId, "payment"),
  );

  if (reservation.source === "marketplace") {
    await confirmMarketplaceBookingAttempt(reservationId);
  }

  const invoiceSource =
    source === "webhook"
      ? paymentClaim.claimed
        ? "stripe_checkout_webhook"
        : "stripe_checkout_webhook_existing_payment"
      : paymentClaim.claimed
        ? "checkout_success_fallback"
        : "checkout_success_existing_payment";
  await tryGenerateInvoiceForPayment(paymentClaim.paymentId, invoiceSource);

  if (paymentClaim.claimed) {
    await db.insert(reservationActivity).values({
      id: nanoid(),
      reservationId,
      activityType: "payment_received",
      description: null,
      metadata: {
        paymentIntentId: details.paymentIntentId,
        chargeId: details.chargeId,
        checkoutSessionId: details.sessionId,
        amount: totalAmount,
        currency,
        method,
        ...(details.processor && {
          processor: details.processor.key,
          processorPaymentId: details.processor.paymentId,
        }),
        type: "rental",
        ...(source === "return" && { source: "success_page_verification" }),
      },
      createdAt: paidAt,
    });

    dispatchNotification("payment_received", {
      actor: "system",
      store: toAdminNotificationStore(store),
      reservation: toNotificationReservation(reservation),
      customer: toNotificationCustomer(reservation.customer),
      payment: { amount: totalAmount, currency },
    }).catch((error: unknown) => {
      log.error("checkout", `payment received notification failed: ${describeError(error)}`);
    });

    notifyPaymentReceived(
      toStoreInfo(store),
      reservation.number,
      totalAmount,
      currency,
      paymentClaim.paymentId,
      { isTest: reservation.isTest },
    ).catch(() => {});
  }

  // Pure, so the activity row can be written with the status change.
  const validationWarnings = evaluateReservationRules({
    startDate: reservation.startDate,
    endDate: reservation.endDate,
    storeSettings: store.settings,
  });
  const reservationConfirmed = await confirmPaidReservationLoggingRefusal(
    {
      reservationId,
      storeId: store.id,
      paymentId: paymentClaim.paymentId,
      stripeCustomerId: details.stripeCustomerId,
      stripePaymentMethodId: details.stripePaymentMethodId,
      depositStatus,
      activityMetadata: {
        source: "online_payment",
        depositAmount,
        depositStatus,
        cardSaved: Boolean(details.stripePaymentMethodId),
        ...(validationWarnings.length > 0 && {
          validationWarnings,
          validationWarningsCount: validationWarnings.length,
        }),
      },
    },
    source,
  );

  // A test reservation (lib/test-reservations) has its own events, never the funnel's.
  if (paymentClaim.claimed && !reservation.isTest) {
    // Each path keeps the meaning its funnel event always had: the webhook
    // reports "was pending before this event", the customer's return reports
    // the actual confirmation outcome (false when a consumable ran out).
    await captureProductServerEvent({
      distinctId: reservation.customerId,
      event: productAnalyticsEvents.checkoutPaymentCompleted,
      properties: {
        feature: "checkout",
        surface: "storefront",
        store_id: store.id,
        // The store owner's person: the customer's event counts on the loueur too.
        merchant_distinct_id: store.userId,
        reservation_id: reservationId,
        customer_id: reservation.customerId,
        source: source === "webhook" ? "stripe_connect_webhook" : "success_page_verification",
        ...reservationChannelAnalyticsProperties(reservation),
        payment_provider: details.processor?.key ?? "stripe",
        amount_cents: toAnalyticsAmountCents(totalAmount),
        deposit_amount_cents: toAnalyticsAmountCents(depositAmount),
        currency,
        has_deposit: depositAmount > 0,
        card_saved: Boolean(details.stripePaymentMethodId),
        payment_intent_present: Boolean(details.paymentIntentId),
        reservation_status_before: statusBefore,
        ...(source === "webhook"
          ? {
              payment_request_present: Boolean(paymentRequestId),
              reservation_confirmed_by_event: statusBefore === "pending",
            }
          : { reservation_confirmed_by_event: reservationConfirmed }),
        ...analytics,
      },
    });
  }

  if (reservationConfirmed) {
    if (validationWarnings.length > 0) {
      log.warn({
        checkout: {
          event: "reservation_confirmed_with_rule_violations",
          source,
          reservationId,
          storeId: store.id,
          warnings: validationWarnings,
        },
      });
    }

    await sendPaidConfirmationMessages(reservation);

    notifyReservationConfirmed(toStoreInfo(store), reservation.number, {
      isTest: reservation.isTest,
    }).catch(() => {});

    // A test reservation stays out of every calendar (lib/test-reservations).
    if (!reservation.isTest) {
      try {
        await markReservationForCalendarSync(store.id, reservationId);
      } catch (error) {
        log.error("checkout", `calendar sync enqueue failed: ${describeError(error)}`);
      }
    }
  }

  log.info({
    checkout: {
      event: "payment_completed",
      source,
      reservationId,
      claimed: paymentClaim.claimed,
      reservationConfirmed,
      depositStatus,
    },
  });

  return { status: "completed", claimed: paymentClaim.claimed, reservationConfirmed };
};

/**
 * The same completion for a session of the store's own processor. Its row was written
 * when the page was opened, under this reservation and this store: the session is known by
 * it, never by what an address or an event says. What was paid is what the processor
 * answers now, with the store's key.
 */
const completeProcessorCheckout = async ({
  storeId,
  reservationId,
  sessionId,
  processor,
  paymentRequestId,
  awaited,
}: {
  storeId: string;
  reservationId: string;
  sessionId: string;
  processor: string;
  paymentRequestId: string | null;
  /** The booking still waits for this payment: what the customer agreed to is taken. */
  awaited: boolean;
}): Promise<CompleteCheckoutPaymentResult> => {
  if (!isProcessorKey(processor)) return { status: "payment_unavailable" };
  const checkout = await readProcessorCheckout(
    { storeId, processor, sessionId },
    { take: awaited },
  );
  // Not read: nothing says it was not paid.
  if (!checkout) return { status: "processing" };
  if (checkout.state === "closed") return { status: "not_paid" };
  if (checkout.state === "open") {
    // A page the customer can still pay on is not paid; one they cannot is being settled.
    return { status: checkout.url ? "not_paid" : "processing" };
  }
  // Only a deposit's page blocks an amount: a rental's is paid.
  if (checkout.state === "held") return { status: "processing" };

  const reservation = await loadReservationForCompletion(reservationId);
  if (!reservation || reservation.storeId !== storeId) return { status: "not_found" };
  const { payment } = checkout;
  return runCheckoutPaymentCompletion({
    source: "return",
    reservation,
    details: {
      sessionId,
      processor: { key: processor, paymentId: payment.id },
      amountTotalCents: payment.amountMinor,
      currency: payment.currency,
      paymentIntentId: null,
      chargeId: null,
      chargeCreatedAt: payment.paidAt,
      stripeCustomerId: null,
      stripePaymentMethodId: null,
      stripeAccountId: null,
      paymentIntentMetadata: null,
      sessionMetadata: null,
    },
    paymentRequestId,
  });
};

/**
 * Shared completion of a checkout payment for a reservation, used by the Connect
 * webhook, by the customer's return and by every read that finds a session paid. The
 * return reads the session and its PaymentIntent on the account the session's
 * payment row records, the one Louez created it on, else on the store's
 * connected account (`checkoutSessionAccount`), and gives the claim that account; a
 * session of the store's own processor is read there (`completeProcessorCheckout`).
 */
export const completeCheckoutPayment = async (
  input: CompleteCheckoutPaymentInput,
): Promise<CompleteCheckoutPaymentResult> => {
  if (input.source === "webhook") {
    const reservation = await loadReservationForCompletion(input.reservationId);
    if (!reservation) {
      return { status: "not_found" };
    }
    return runCheckoutPaymentCompletion({
      source: "webhook",
      reservation,
      details: { ...input.stripe, processor: null },
      paymentRequestId: input.paymentRequestId,
      analytics: input.analytics,
    });
  }

  const store = await db.query.stores.findFirst({
    where: eq(stores.id, input.storeId),
    columns: { id: true, stripeAccountId: true },
  });
  if (!store) {
    return { status: "not_found" };
  }

  // The session's payment row of this reservation in this store, read before
  // Stripe is asked: its account is the one the session lives on, even one the
  // store has left or disconnected since.
  const [sessionRow] = await db
    .select({
      origin: payments.origin,
      status: payments.status,
      processor: payments.processor,
      paymentRequestId: payments.paymentRequestId,
      stripeAccountId: payments.stripeAccountId,
    })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .where(
      and(
        eq(payments.reservationId, input.reservationId),
        eq(payments.checkoutSessionId, input.checkoutSessionId),
        eq(reservations.storeId, store.id),
      ),
    )
    .limit(1);
  if (sessionRow?.processor) {
    return completeProcessorCheckout({
      storeId: store.id,
      reservationId: input.reservationId,
      sessionId: input.checkoutSessionId,
      processor: sessionRow.processor,
      paymentRequestId: sessionRow.paymentRequestId,
      awaited: sessionRow.status === "pending",
    });
  }
  const sessionAccount = checkoutSessionAccount({
    recordedAccountId:
      sessionRow && isSessionCreationRow(sessionRow) ? sessionRow.stripeAccountId : null,
    storeAccountId: store.stripeAccountId,
  });
  if (!sessionAccount) {
    return { status: "payment_unavailable" };
  }

  const session = await getCheckoutSession(sessionAccount, input.checkoutSessionId);

  // The session id comes from the URL: it must be the session created for
  // THIS reservation (`createCheckoutSession` stamps the id in the metadata),
  // and of this store when its fee metadata names one, otherwise a paid session
  // could be replayed onto another reservation.
  if (
    session.metadata?.reservationId !== input.reservationId ||
    (session.metadata?.storeId !== undefined && session.metadata.storeId !== store.id)
  ) {
    log.warn({
      security: {
        event: "checkout_session_reservation_mismatch",
        storeId: store.id,
        reservationId: input.reservationId,
        sessionId: session.id,
      },
    });
    return { status: "not_found" };
  }

  if (session.paymentStatus !== "paid") {
    return { status: "not_paid" };
  }

  let paymentIntentId: string | null = null;
  let chargeId: string | null = null;
  let chargeCreatedAt: Date | null = null;
  let stripeCustomerId: string | null = null;
  let stripePaymentMethodId: string | null = null;
  let paymentIntentMetadata: Record<string, string> | null = null;
  if (session.paymentIntentId) {
    const paymentIntent = await stripe.paymentIntents.retrieve(
      session.paymentIntentId,
      { expand: ["latest_charge"] },
      { stripeAccount: sessionAccount },
    );
    paymentIntentId = paymentIntent.id;
    const charge = paymentIntent.latest_charge;
    if (typeof charge === "string") {
      chargeId = charge;
    } else if (charge) {
      chargeId = charge.id;
      chargeCreatedAt = new Date(charge.created * 1000);
    }
    stripeCustomerId = typeof paymentIntent.customer === "string" ? paymentIntent.customer : null;
    stripePaymentMethodId =
      typeof paymentIntent.payment_method === "string" ? paymentIntent.payment_method : null;
    paymentIntentMetadata = paymentIntent.metadata;
  }
  if (!stripeCustomerId && session.customerId) {
    stripeCustomerId = session.customerId;
  }

  const reservation = await loadReservationForCompletion(input.reservationId);
  if (!reservation || reservation.storeId !== store.id) {
    return { status: "not_found" };
  }

  return runCheckoutPaymentCompletion({
    source: "return",
    reservation,
    details: {
      sessionId: session.id,
      processor: null,
      amountTotalCents: session.amountTotal || 0,
      currency: session.currency,
      paymentIntentId,
      chargeId,
      chargeCreatedAt,
      stripeCustomerId,
      stripePaymentMethodId,
      stripeAccountId: sessionAccount,
      paymentIntentMetadata,
      sessionMetadata: session.metadata,
    },
    // Louez wrote it on the session it created for the request.
    paymentRequestId: session.metadata?.paymentRequestId ?? null,
  });
};
