import "server-only";

import { and, eq } from "drizzle-orm";

import { db, reservations, stores } from "@louez/db";
import { collectableMinor, paymentCollectorOf } from "@louez/payments/collector";
import {
  roundDownToMinorUnit,
  validateStripePaymentAmount,
  getRentalBalance,
  rentalChargeRefusal,
} from "@louez/utils";

import { env } from "@/env";
import { reservationTotalsMinor } from "@/lib/billing-sync/money";
import { timingSafeEqualStrings } from "@/lib/catalog-auth";
import { log } from "@/lib/evlog";
import { buildFeeMetadata, planApplicationFee } from "@/lib/pay-as-you-go";
import {
  captureProductServerEvent,
  toAnalyticsAmountCents,
} from "@/lib/product-analytics/analytics";
import { productAnalyticsEvents } from "@/lib/product-analytics/analytics-events";
import { openProcessorCheckout } from "@/lib/payments/processor-checkout";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { openRentalCheckoutSession } from "@/lib/reservations/rental-session-gate";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { TEST_RESERVATION_REFUSED_ERROR } from "@/lib/test-reservations/refusal";
import {
  createCheckoutSession,
  fromStripeCents,
  toStripeChargeCents,
  toStripeCents,
} from "@/lib/stripe";
import { paymentInsuranceShareMinor } from "@/lib/stripe/payment-completion";

interface OpenedPaymentSession {
  sessionId: string;
  url: string;
  /** Null for a page opened earlier and handed out again. */
  expiresAt: Date | null;
  /** Null when Louez takes nothing at source: on the store's own processor. */
  feePlan: Awaited<ReturnType<typeof planApplicationFee>> | null;
}

export async function createReservationPaymentSessionForCustomer(
  storeSlug: string,
  reservationId: string,
  customerId: string,
  source: "account_page" | "quote_acceptance" | "marketplace" | "checkout_resume",
  options?: {
    allowPendingReservation?: boolean;
    successUrl?: string;
    cancelUrl?: string;
    marketplaceSecret?: string;
    /**
     * Trusted callers only: charge this instead of what remains of the rental. The
     * resumed checkout's own charge (a partial deposit or the total), its first payment.
     */
    chargeAmount?: number;
    /**
     * The verified marketplace only: its checkout holds the booking's marketplace
     * attempt, in a transaction on another connection, while it awaits this call.
     */
    callerHoldsMarketplaceAttempt?: boolean;
  },
) {
  try {
    let isVerifiedMarketplaceSource = false;
    if (source === "marketplace") {
      if (
        !env.MARKETPLACE_CATALOG_SECRET ||
        !options?.marketplaceSecret ||
        !(await timingSafeEqualStrings(env.MARKETPLACE_CATALOG_SECRET, options.marketplaceSecret))
      ) {
        return { error: "errors.invalidData" };
      }
      isVerifiedMarketplaceSource = true;
    }

    // The checkout cancelled page resumes a pending online checkout server-side;
    // it is as trusted as the marketplace secret.
    const isTrustedCaller = isVerifiedMarketplaceSource || source === "checkout_resume";
    const allowPendingReservation = isTrustedCaller && options?.allowPendingReservation === true;
    const successUrl = isTrustedCaller ? options?.successUrl : undefined;
    const cancelUrl = isTrustedCaller ? options?.cancelUrl : undefined;

    const store = await db.query.stores.findFirst({
      where: eq(stores.slug, storeSlug),
    });

    if (!store) {
      return { error: "errors.storeNotFound" };
    }

    // The marketplace takes its own fee and refunds through Stripe Connect only.
    const collector = paymentCollectorOf(store);
    if (!collector || (source === "marketplace" && collector.kind !== "stripe_connect")) {
      return { error: "errors.paymentNotAvailable" };
    }

    const reservation = await db.query.reservations.findFirst({
      where: and(
        eq(reservations.id, reservationId),
        eq(reservations.storeId, store.id),
        eq(reservations.customerId, customerId),
      ),
      with: {
        customer: true,
        items: true,
        payments: true,
      },
    });

    if (!reservation) {
      return { error: "errors.reservationNotFound" };
    }
    // A test reservation is never paid through Stripe (lib/test-reservations).
    if (reservation.isTest) {
      return { error: TEST_RESERVATION_REFUSED_ERROR };
    }

    // A balance is paid while the rental is confirmed, runs, or after it ended.
    const allowedStatuses = allowPendingReservation
      ? ["pending", "confirmed", "ongoing", "completed"]
      : ["confirmed", "ongoing", "completed"];
    if (!allowedStatuses.includes(reservation.status)) {
      return { error: "errors.invalidStatus" };
    }

    // The reservation is paid in its own currency, whatever the store's is now, and
    // only a payment in that currency has paid it.
    const currency = reservationCurrency(reservation.currency, store.settings);
    const fixedCharge =
      isTrustedCaller && options?.chargeAmount !== undefined ? options.chargeAmount : null;
    // What remains of the rental (`getRentalBalance`), unless a trusted caller fixes it.
    const charge = {
      amount: fixedCharge ?? getRentalBalance(reservation, currency).due,
      fixed: fixedCharge !== null,
    };
    const chargeCents = collectableMinor(
      collector,
      toStripeChargeCents(charge.amount, currency),
      currency,
    );
    const chargeAmount = fromStripeCents(chargeCents, currency);

    // The reservation as read takes this charge, by `rentalChargeRefusal`: read
    // before the session is created, under the reservation's lock before it is
    // installed, and after an earlier session was found paid.
    const balanceRefusal = (payable: Parameters<typeof getRentalBalance>[0]) =>
      rentalChargeRefusal(getRentalBalance(payable, currency), charge, currency);
    const refusal = balanceRefusal(reservation);
    if (refusal) {
      return { error: refusal };
    }

    // The checkout's minimum, with its message: a balance below it is not charged online.
    const paymentAmount = validateStripePaymentAmount(chargeAmount, currency);
    if (!paymentAmount.ok) {
      return {
        error: paymentAmount.error,
        errorParams: "params" in paymentAmount ? paymentAmount.params : undefined,
      };
    }

    // The marketplace's checkout holds the booking's attempt while it awaits this
    // call, and its expiry and failure take the reservation's lock, then the
    // attempt: asking for the reservation's lock here, on another connection,
    // would close a wait cycle the database cannot see. For that caller the gate
    // runs the same reads, conditions and conditional writes without the
    // reservation's lock: the attempt its caller holds serialises them against the
    // marketplace's expiry and failure, which take it too. It does not serialise
    // them against a store's cancellation of the booking from the dashboard.
    const callerHoldsMarketplaceAttempt =
      isVerifiedMarketplaceSource && options?.callerHoldsMarketplaceAttempt === true;

    const insuranceShareMinor = paymentInsuranceShareMinor("rental", chargeCents, () =>
      reservationTotalsMinor({
        reservation,
        storeSettings: store.settings,
        items: reservation.items,
      }),
    );

    const customerName = `${reservation.customer.firstName} ${reservation.customer.lastName}`;
    // The return reads the session where it was opened, then lands on the reservation.
    const returnUrl =
      successUrl ??
      getStorefrontUrl(storeSlug, `/account/reservations/${reservationId}/payment-return`);
    const cancelledUrl =
      cancelUrl ??
      getStorefrontUrl(storeSlug, `/account/reservations/${reservationId}?payment=cancelled`);

    // The rental's one gate, shared with the payment request: it replaces the
    // rental's open session, and installs this one only on a reservation still
    // payable, as its lock holds it.
    const outcome = await openRentalCheckoutSession({
      storeId: store.id,
      reservationId,
      collector,
      callerHoldsMarketplaceAttempt,
      check: async (_tx, locked) => {
        if (!locked || !allowedStatuses.includes(locked.status)) return "errors.invalidStatus";
        return balanceRefusal(locked);
      },
      reopen: (open): OpenedPaymentSession => ({ ...open, expiresAt: null, feePlan: null }),
      create: async ({ idempotencyKey, paymentId }): Promise<OpenedPaymentSession> => {
        if (collector.kind === "processor") {
          const opened = await openProcessorCheckout({
            storeId: store.id,
            processor: collector.processor,
            paymentId,
            amountMinor: chargeCents,
            currency,
            description: `Reservation #${reservation.number}`,
            customer: { email: reservation.customer.email, name: customerName },
            returnUrl,
            cancelUrl: cancelledUrl,
            locale: reservation.locale ?? undefined,
          });
          return { ...opened, feePlan: null };
        }
        const feePlan = await planApplicationFee({
          storeId: store.id,
          reservationId,
          kind: "rental",
          chargeMinor: chargeCents,
          currency,
          insuranceShareMinor: insuranceShareMinor ?? 0,
          includeMarketplaceFee: reservation.source === "marketplace",
        });
        const session = await createCheckoutSession({
          stripeAccountId: collector.accountId,
          idempotencyKey,
          reservationId,
          reservationNumber: reservation.number,
          customerEmail: reservation.customer.email,
          customerName,
          lineItems: [
            {
              name: `Reservation #${reservation.number}`,
              quantity: 1,
              unitAmount: chargeCents,
            },
          ],
          depositAmount: toStripeCents(Number.parseFloat(reservation.depositAmount), currency),
          currency,
          applicationFeeAmount: feePlan.applicationFeeCents,
          feeMetadata: buildFeeMetadata(feePlan, {
            insuranceShareMinor: insuranceShareMinor ?? 0,
            paymentKind: "rental",
            reservationId,
            storeId: store.id,
          }),
          successUrl: returnUrl,
          cancelUrl: cancelledUrl,
          ...(source === "checkout_resume" ? { checkoutFlow: "storefront_checkout" as const } : {}),
        });
        return { ...session, feePlan };
      },
      attempt: {
        chargeMinor: chargeCents,
        currency,
        origin: "customer_session",
        activity: { source },
      },
    });
    if (!outcome.ok) {
      // An earlier session was paid, and recorded when it could be: the balance
      // says what that leaves. One that may still be paid, or another payment
      // opened meanwhile: nothing new, the next call asks again.
      if (outcome.refusal === "paid") {
        const now = await db.query.reservations.findFirst({
          columns: { totalAmount: true },
          where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
          with: { payments: true },
        });
        return {
          error: (now && balanceRefusal(now)) || "errors.reservationChangedMeanwhile",
        };
      }
      return {
        error: outcome.refusal === "busy" ? "errors.paymentSessionError" : outcome.refusal,
      };
    }
    const { url, sessionId, expiresAt, feePlan } = outcome.session;

    await captureProductServerEvent({
      distinctId: customerId,
      event: productAnalyticsEvents.checkoutPaymentStarted,
      properties: {
        feature: "customer_account",
        surface: "storefront",
        store_id: store.id,
        reservation_id: reservationId,
        customer_id: customerId,
        source,
        payment_provider: collector.kind === "processor" ? collector.processor : "stripe",
        // Full when it charges the whole total, as it can be charged.
        payment_mode:
          chargeAmount < roundDownToMinorUnit(Number.parseFloat(reservation.totalAmount), currency)
            ? "partial"
            : "full",
        amount_cents: toAnalyticsAmountCents(chargeAmount),
        total_amount_cents: toAnalyticsAmountCents(reservation.totalAmount),
        deposit_amount_cents: toAnalyticsAmountCents(reservation.depositAmount),
        application_fee_cents: feePlan?.applicationFeeCents ?? 0,
        reservation_fee_cents: feePlan?.reservationFeeCents ?? 0,
        marketplace_fee_cents: feePlan?.marketplaceFeeCents ?? 0,
        currency,
      },
    });

    return { success: true, paymentUrl: url, sessionId, expiresAt };
  } catch (error) {
    log.error({
      checkout: {
        event: "payment_session_failed",
        reservationId,
        source,
        error: error instanceof Error ? error.message : String(error),
      },
    });
    return { error: "errors.paymentSessionError" };
  }
}
