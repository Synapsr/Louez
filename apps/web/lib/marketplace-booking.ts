import { and, eq } from "drizzle-orm";

import type {
  MarketplaceCancellationAdapter,
  MarketplaceCheckoutAdapter,
  MarketplaceHoldAdapter,
} from "@louez/api/services";
import { db, isPaymentReceiptSql, markReservationIds, payments } from "@louez/db";

import { describeWebhookError } from "@/app/api/webhooks/stripe/connect/webhook-error";
import { env } from "@/env";
import { runReservationEffects } from "@/lib/billing/reservation-effects";
import { cancelTulipContractForReservation } from "@/lib/integrations/tulip/contracts";
import { createReservation } from "@/lib/reservations/create-reservation";
import { createReservationPaymentSessionForCustomer } from "@/lib/reservations/payment-session";
import { checkoutSessionAccount } from "@/lib/reservations/checkout-session-account";
import { getCheckoutSession } from "@/lib/stripe";
import { getStripe } from "@/lib/stripe/client";
import { MARKETPLACE_SALES_CHANNEL } from "@/lib/util.sales-channel";

import { log, useLogger } from "./evlog";

export const marketplaceHoldAdapter: MarketplaceHoldAdapter = {
  createReservation: async (input) => {
    const result = await createReservation({
      reservationId: input.reservationId,
      storeId: input.storeId,
      customer: {
        email: input.customer.email,
        firstName: input.customer.firstName,
        lastName: input.customer.lastName,
        ...(input.customer.phone ? { phone: input.customer.phone } : {}),
        customerType: input.customer.customerType ?? "individual",
        ...(input.customer.companyName ? { companyName: input.customer.companyName } : {}),
        ...(input.customer.companyNumber ? { companyNumber: input.customer.companyNumber } : {}),
        ...(input.customer.vatNumber ? { vatNumber: input.customer.vatNumber } : {}),
      },
      items: input.items.map((item, index) => ({
        lineId: index.toString(),
        productId: item.productId,
        selectedAttributes: item.attributes,
        quantity: item.quantity,
        startDate: input.startAt,
        endDate: input.endAt,
        unitPrice: item.unitPrice,
        depositPerUnit: item.depositPerUnit,
      })),
      subtotalAmount: input.subtotal,
      depositAmount: input.deposit,
      totalAmount: input.total,
      locale: input.locale,
      source: "marketplace",
      salesChannel: MARKETPLACE_SALES_CHANNEL,
      marketplaceSecret: env.MARKETPLACE_CATALOG_SECRET,
    });

    if (!result.ok) {
      return {
        success: false,
        error: result.error,
        errorParams: result.params,
        details: result.details,
      };
    }

    return {
      success: true,
      reservationId: result.reservationId,
      customerId: result.customerId,
    };
  },
  auditIdentityConflict: (conflict) => {
    useLogger().set({
      marketplaceIdentityConflict: conflict,
    });
  },
};

export const marketplaceCheckoutAdapter: MarketplaceCheckoutAdapter = {
  createCheckout: async (input) => {
    const result = await createReservationPaymentSessionForCustomer(
      input.storeSlug,
      input.reservationId,
      input.customerId,
      "marketplace",
      {
        allowPendingReservation: true,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
        marketplaceSecret: env.MARKETPLACE_CATALOG_SECRET,
        // `checkoutMarketplaceBooking` holds the booking's attempt while it awaits this.
        callerHoldsMarketplaceAttempt: true,
      },
    );

    if (!result.success || !result.paymentUrl || !result.sessionId || !result.expiresAt) {
      return {
        success: false,
        error: result.error ?? "errors.paymentSessionError",
        errorParams: result.errorParams,
      };
    }

    return {
      success: true,
      checkoutUrl: result.paymentUrl,
      sessionId: result.sessionId,
      expiresAt: result.expiresAt,
    };
  },
  getCheckout: async (stripeAccountId, sessionId) => {
    const session = await getCheckoutSession(stripeAccountId, sessionId);
    return {
      status: session.status,
      paymentStatus: session.paymentStatus,
      url: session.url,
      expiresAt: session.expiresAt,
    };
  },
};

export const marketplaceCancellationAdapter: MarketplaceCancellationAdapter = {
  runReservationEffects,
  releasePendingPayments: async ({ reservationId, storeStripeAccountId }) => {
    const pendingPayments = await db.query.payments.findMany({
      where: and(
        eq(payments.reservationId, reservationId),
        eq(payments.type, "rental"),
        eq(payments.method, "stripe"),
        eq(payments.status, "pending"),
        // Money on its way in only: a refund still pending at Stripe is left as it is.
        isPaymentReceiptSql(),
      ),
      columns: { id: true, stripeCheckoutSessionId: true, stripeAccountId: true },
    });

    for (const payment of pendingPayments) {
      const sessionId = payment.stripeCheckoutSessionId;
      // On the account the session was created on, even one the store has left since.
      const stripeAccountId = checkoutSessionAccount({
        recordedAccountId: payment.stripeAccountId,
        storeAccountId: storeStripeAccountId,
      });
      // A session not expired (already complete or expired, Stripe not reached, or
      // no account to reach it on) is left for Stripe to expire: the payment is still
      // cancelled below.
      const notExpired = (details: Record<string, unknown>) =>
        log.warn({
          marketplaceBooking: {
            event: "cancelled_session_not_expired",
            reservationId,
            sessionId,
            stripeAccountId,
            ...details,
          },
        });
      if (sessionId && !stripeAccountId) notExpired({ reason: "no_account" });
      else if (sessionId && stripeAccountId) {
        try {
          await getStripe().checkout.sessions.expire(sessionId, { stripeAccount: stripeAccountId });
        } catch (error) {
          notExpired(describeWebhookError(error));
        }
      }
      await db.transaction(async (tx) => {
        await tx
          .update(payments)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(and(eq(payments.id, payment.id), eq(payments.reservationId, reservationId)));
        await markReservationIds(tx, [reservationId]);
      });
    }
  },
  runCancellationSideEffects: async (reservationId) => {
    try {
      await cancelTulipContractForReservation({ reservationId });
    } catch (error) {
      useLogger().error(
        error instanceof Error
          ? error
          : new Error("Marketplace cancellation insurance release failed"),
      );
    }
  },
};
