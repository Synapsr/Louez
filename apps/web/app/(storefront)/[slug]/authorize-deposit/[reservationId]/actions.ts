"use server";

import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";

import { db, reservations, verificationCodes } from "@louez/db";
import { usesStripeConnect } from "@louez/payments/collector";

import { log } from "@/lib/evlog";
import {
  INSTANT_ACCESS_SHORT_TTL_MS,
  createReservationInstantAccessUrl,
} from "@/lib/customer-auth/instant-access";
import { depositHoldDeps } from "@/lib/reservations/deposit-hold-live";
import { stripeDepositHold } from "@/lib/reservations/deposit-hold-stripe";
import {
  customerIntentAccount,
  recordCustomerIntent,
  settleDepositIntent,
} from "@/lib/reservations/deposit-hold-writes";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { createDepositAuthorizationIntent, toStripeCents } from "@/lib/stripe";

import { verifyDepositHold } from "./util.deposit-hold";

export type DepositAuthorizationError =
  | "store_not_found"
  | "reservation_not_found"
  | "invalid_token"
  | "stripe_not_configured"
  | "deposit_already_authorized"
  | "no_deposit_required"
  | "payment_intent_creation_failed"
  | "not_authorized"
  | "confirmation_failed";

export type DepositAuthorizationData =
  | {
      ok: true;
      store: {
        id: string;
        name: string;
        slug: string;
        theme: { primaryColor: string; mode: "light" | "dark" } | null;
      };
      reservation: { id: string; number: string; depositAmount: number };
      customer: { firstName: string; email: string };
      currency: string;
    }
  | { ok: false; error: DepositAuthorizationError };

export type DepositPaymentIntentResult =
  /** The PaymentIntent's secret, and the connected account Stripe.js confirms it on. */
  | { ok: true; clientSecret: string; stripeAccountId: string }
  | { ok: false; error: DepositAuthorizationError };

export type ConfirmDepositAuthorizationResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; error: DepositAuthorizationError };

const accessInputSchema = z.object({
  slug: z.string().trim().min(1).max(100),
  reservationId: z.string().trim().min(1).max(64),
  token: z.string().trim().min(1).max(128).optional(),
});

const confirmInputSchema = accessInputSchema.extend({
  token: z.string().trim().min(1).max(128),
  paymentIntentId: z.string().trim().min(1).max(255),
});

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Store, reservation, token and deposit checks shared by the three actions.
 * A missing token is an invalid token: the page is only reachable by link. A new
 * authorization is taken on the store's account of today, which must take charges;
 * a confirmation is read on the account its PaymentIntent was created on, whatever the
 * store holds now.
 */
const loadDepositContext = async (
  { slug, reservationId, token }: z.infer<typeof accessInputSchema>,
  use: "new_authorization" | "confirmation",
) => {
  const store = await getStoreBySlug(slug);
  if (!store) {
    return { ok: false as const, error: "store_not_found" as const };
  }

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    with: { customer: true },
  });
  if (!reservation) {
    return { ok: false as const, error: "reservation_not_found" as const };
  }

  if (!token) {
    return { ok: false as const, error: "invalid_token" as const };
  }
  const verification = await db.query.verificationCodes.findFirst({
    columns: { id: true },
    where: and(
      eq(verificationCodes.token, token),
      eq(verificationCodes.reservationId, reservationId),
      eq(verificationCodes.storeId, store.id),
      gt(verificationCodes.expiresAt, new Date()),
    ),
  });
  if (!verification) {
    return { ok: false as const, error: "invalid_token" as const };
  }

  // An archived reservation is asked no new deposit: its link no longer opens the
  // page. A PaymentIntent the customer already confirmed is still recorded.
  if (use === "new_authorization" && reservation.archivedAt) {
    return { ok: false as const, error: "invalid_token" as const };
  }

  // A test reservation holds nothing on a card (lib/test-reservations): for it,
  // online payment is not available, before Stripe is asked anything.
  const chargeable = usesStripeConnect(store);
  if ((use === "new_authorization" && !chargeable) || reservation.isTest) {
    return { ok: false as const, error: "stripe_not_configured" as const };
  }

  // The deposit was agreed in the reservation's currency, whatever the store's is now.
  const currency = reservationCurrency(reservation.currency, store.settings);
  const depositAmount = Number.parseFloat(reservation.depositAmount || "0");
  if (!(depositAmount > 0)) {
    return { ok: false as const, error: "no_deposit_required" as const };
  }

  return { ok: true as const, store, reservation, currency, depositAmount };
};

const isDepositHeld = (status: string | null): boolean =>
  status === "authorized" || status === "captured";

export const getDepositAuthorizationData = async (
  rawInput: z.input<typeof accessInputSchema>,
): Promise<DepositAuthorizationData> => {
  const parsed = accessInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "invalid_token" };
  }

  const context = await loadDepositContext(parsed.data, "new_authorization");
  if (!context.ok) {
    return context;
  }
  if (isDepositHeld(context.reservation.depositStatus)) {
    return { ok: false, error: "deposit_already_authorized" };
  }

  const { store, reservation, currency, depositAmount } = context;
  return {
    ok: true,
    store: {
      id: store.id,
      name: store.name,
      slug: store.slug,
      theme: store.theme
        ? { primaryColor: store.theme.primaryColor, mode: store.theme.mode }
        : null,
    },
    reservation: { id: reservation.id, number: reservation.number, depositAmount },
    customer: { firstName: reservation.customer.firstName, email: reservation.customer.email },
    currency,
  };
};

/**
 * A manual-capture PaymentIntent for the hold, on the store's account of today; the
 * client secret feeds Stripe Elements, on that account. The PaymentIntent and its
 * account are recorded before the customer gets it (`recordCustomerIntent`): its
 * confirmation and its events are then believed from that account, even once the
 * store has left it or disconnected.
 */
export const createDepositPaymentIntent = async (
  rawInput: z.input<typeof accessInputSchema>,
): Promise<DepositPaymentIntentResult> => {
  const parsed = accessInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "invalid_token" };
  }

  const context = await loadDepositContext(parsed.data, "new_authorization");
  if (!context.ok) {
    return context;
  }
  if (isDepositHeld(context.reservation.depositStatus)) {
    return { ok: false, error: "deposit_already_authorized" };
  }

  const { store, reservation, currency, depositAmount } = context;
  const accountId = store.stripeAccountId;
  if (!accountId) {
    return { ok: false, error: "stripe_not_configured" };
  }
  try {
    const amountMinor = toStripeCents(depositAmount, currency);
    const intent = await createDepositAuthorizationIntent({
      stripeAccountId: accountId,
      amount: amountMinor,
      currency,
      reservationId: reservation.id,
      reservationNumber: reservation.number,
      customerName: `${reservation.customer.firstName} ${reservation.customer.lastName}`,
    });
    const recorded = await recordCustomerIntent(db, {
      reservationId: reservation.id,
      accountId,
      paymentIntentId: intent.paymentIntentId,
      amountMinor,
      currency,
    });
    if (recorded !== "recorded") {
      // Archived (or gone) since the page opened: the customer never gets the
      // PaymentIntent, and Stripe is asked to cancel it. Nothing is held on it yet.
      await stripeDepositHold.release(accountId, intent.paymentIntentId).catch((error) => {
        log.warn(
          "authorize-deposit",
          `unused payment intent ${intent.paymentIntentId} not cancelled: ${describeError(error)}`,
        );
      });
      return {
        ok: false,
        error: recorded === "archived" ? "invalid_token" : "reservation_not_found",
      };
    }
    return { ok: true, clientSecret: intent.clientSecret, stripeAccountId: accountId };
  } catch (error) {
    log.error("authorize-deposit", `payment intent failed: ${describeError(error)}`);
    return { ok: false, error: "payment_intent_creation_failed" };
  }
};

/**
 * Record the hold once Stripe confirms it. The PaymentIntent is re-read from
 * Stripe, on the account Louez created it on (`createDepositPaymentIntent`), even
 * one the store has left or disconnected from since; on the store's account for one
 * Louez has no record of. Only a `requires_capture` intent of this reservation, for
 * the deposit amount, marks the deposit authorised. Idempotent on the intent id.
 * An authorization that is not the reservation's hold, because the reservation
 * holds another, is recorded with its release owed, and the outbox releases it.
 */
export const confirmDepositAuthorization = async (
  rawInput: z.input<typeof confirmInputSchema>,
): Promise<ConfirmDepositAuthorizationResult> => {
  const parsed = confirmInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "invalid_token" };
  }

  const context = await loadDepositContext(parsed.data, "confirmation");
  if (!context.ok) {
    return context;
  }

  const { store, reservation, currency, depositAmount } = context;
  const { paymentIntentId } = parsed.data;
  const buildRedirectUrl = () =>
    createReservationInstantAccessUrl({
      storeId: store.id,
      storeSlug: store.slug,
      customerEmail: reservation.customer.email,
      reservationId: reservation.id,
      redirectPath: `/account/reservations/${reservation.id}?event=deposit_authorized`,
      ttlMs: INSTANT_ACCESS_SHORT_TTL_MS,
    });

  try {
    const accountId =
      (await customerIntentAccount(db, { reservationId: reservation.id, paymentIntentId })) ??
      store.stripeAccountId;
    if (!accountId) {
      return { ok: false, error: "stripe_not_configured" };
    }
    const intent = await stripeDepositHold.readIntent(accountId, paymentIntentId);
    const alreadyHeld = isDepositHeld(reservation.depositStatus);
    const verdict = verifyDepositHold(
      {
        status: intent.status,
        amount: intent.amountMinor,
        currency: intent.currency,
        paymentMethodId: intent.paymentMethodId,
        metadataReservationId: intent.reservationId,
      },
      {
        reservationId: reservation.id,
        amountCents: toStripeCents(depositAmount, currency),
        currency,
      },
    );
    if (!verdict.ok) {
      log.warn("authorize-deposit", `hold rejected: ${verdict.reason} (${paymentIntentId})`);
      return { ok: false, error: alreadyHeld ? "deposit_already_authorized" : "not_authorized" };
    }

    // The Connect webhook records the same PaymentIntent: one write, whoever comes
    // first (lib/reservations/deposit-hold-writes.ts).
    const settled = await settleDepositIntent(db, {
      reservationId: reservation.id,
      storeId: store.id,
      accountId,
      intent,
      actorUserId: null,
    });
    if (settled.status === "reservation_not_found") {
      return { ok: false, error: "reservation_not_found" };
    }
    if (settled.status === "refused") {
      log.warn("authorize-deposit", `hold refused: ${settled.reason} (${paymentIntentId})`);
      return { ok: false, error: "not_authorized" };
    }
    // The reservation already holds an authorization: a second one, confirmed in
    // another tab or after the store's own, has its release owed, which the outbox
    // asks Stripe for.
    depositHoldDeps.dispatchEffects(settled.effectIds);
    if (settled.outcome === "superseded") {
      return { ok: false, error: "deposit_already_authorized" };
    }
    if (settled.outcome !== "authorized") {
      return { ok: false, error: alreadyHeld ? "deposit_already_authorized" : "not_authorized" };
    }

    return { ok: true, redirectUrl: await buildRedirectUrl() };
  } catch (error) {
    log.error("authorize-deposit", `confirmation failed: ${describeError(error)}`);
    return { ok: false, error: "confirmation_failed" };
  }
};
