import { nanoid } from "nanoid";

import { db, markReservation, payments, reservationActivity } from "@louez/db";
import { type CollectingStore, collectableMinor, paymentCollectorOf } from "@louez/payments/collector";

import { toMinorOrThrow } from "@/lib/billing-sync/money";
import { log } from "@/lib/evlog";
import { buildFeeMetadata, planApplicationFee } from "@/lib/pay-as-you-go";
import { openProcessorCheckout } from "@/lib/payments/processor-checkout";
import {
  captureProductServerEvent,
  toAnalyticsAmountCents,
} from "@/lib/product-analytics/analytics";
import { productAnalyticsEvents } from "@/lib/product-analytics/analytics-events";
import { getStorefrontUrl } from "@/lib/storefront-url";
import {
  createCheckoutSession,
  fromStripeCents,
  toStripeChargeCents,
  toStripeCents,
} from "@/lib/stripe";
import { paymentInsuranceShareMinor } from "@/lib/stripe/payment-completion";

import { collectorColumns, openedBy } from "./checkout-session-account";
import { readCheckoutSessionState } from "./checkout-session-settlement";
import {
  buildStripeLineItems,
  getCheckoutChargeAmount,
  sumStripeLineItems,
} from "./build-stripe-line-items";
import { runAfterResponse } from "./post-creation-effects";
import {
  DELIVERY_TAX_LINE_ID,
  getItemTaxLineId,
  INSURANCE_TAX_LINE_ID,
  type PricedCartLine,
  type ReservationTotals,
} from "@louez/api/services/price-cart";

export interface StartCheckoutPaymentInput {
  store: CollectingStore & {
    id: string;
    slug: string;
    settings: { currency?: string; onlinePaymentDepositPercentage?: number } | null;
  };
  reservation: {
    id: string;
    number: string;
    customerId: string;
    customerEmail: string;
    customerName: string;
  };
  lines: PricedCartLine[];
  totals: ReservationTotals;
  insuranceAmount: number;
  locale: string | undefined;
  /** Where the payment page sends the customer back; the reservation id is appended. */
  returnUrls?: { successPath: string; cancelPath: string };
}

/**
 * Open the payment page of a reservation in payment mode, on Stripe or on the store's
 * own processor, and record the pending payment plus the `payment_initiated` activity
 * in one transaction. A null result makes the caller cancel the unpaid checkout
 * and return an error instead of silently turning it into a request.
 */
export const startCheckoutPayment = async ({
  store,
  reservation,
  lines,
  totals,
  insuranceAmount,
  locale,
  returnUrls,
}: StartCheckoutPaymentInput): Promise<string | null> => {
  const collector = paymentCollectorOf(store);
  if (!collector) {
    return null;
  }
  const { method, ...openedWith } = collectorColumns(collector);
  const provider = collector.kind === "processor" ? collector.processor : "stripe";
  const paymentId = nanoid();
  let createdSessionId: string | null = null;

  try {
    const currency = store.settings?.currency || "EUR";
    const baseUrl = getStorefrontUrl(store.slug);
    const depositPercentage = store.settings?.onlinePaymentDepositPercentage ?? 100;
    const { isPartialPayment, finalChargeAmount } = getCheckoutChargeAmount({
      total: totals.total,
      depositPercentage,
      currency,
    });

    const lineItems = buildStripeLineItems({
      reservationNumber: reservation.number,
      isPartialPayment,
      depositPercentage,
      finalChargeAmount,
      displayMode: totals.displayMode,
      discountAmount: totals.discount,
      items: lines.map((line, index) => ({
        name: line.productName,
        quantity: line.quantity,
        subtotal: line.subtotal,
        taxLine: totals.taxByLineId.get(getItemTaxLineId(index)),
      })),
      insuranceAmount,
      insuranceTaxLine: totals.taxByLineId.get(INSURANCE_TAX_LINE_ID),
      deliveryFee: totals.deliveryFee,
      deliveryTaxLine: totals.taxByLineId.get(DELIVERY_TAX_LINE_ID),
      // Each line rounded down to the currency's minor unit: the session never
      // charges more than the total.
      toCents: (amount) => toStripeChargeCents(amount, currency),
    });

    // What the session charges, the sum of its lines; its pending row states it.
    const chargeCents = collectableMinor(collector, sumStripeLineItems(lineItems), currency);
    const chargedAmount = fromStripeCents(chargeCents, currency);
    // The reservation was just written from these totals, tax included.
    const insuranceShareMinor = paymentInsuranceShareMinor("rental", chargeCents, () => ({
      insuranceMinor: toMinorOrThrow(insuranceAmount.toFixed(2), currency),
      totalInclTaxMinor: toMinorOrThrow(totals.total.toFixed(2), currency),
    }));
    // The platform fee is taken from the online payment as a Stripe application
    // fee, from the store's billing policy or the legacy planner, capped below the
    // charge amount. The payment copies it from the metadata when it completes.
    // On the store's own processor nothing is taken: the month end bills the commission.
    const feePlan =
      collector.kind === "stripe_connect"
        ? await planApplicationFee({
            storeId: store.id,
            reservationId: reservation.id,
            kind: "rental",
            chargeMinor: chargeCents,
            currency,
            insuranceShareMinor: insuranceShareMinor ?? 0,
          })
        : null;

    // Both landings carry the reservation id: the return route completes the
    // payment and mints a short access token, the cancelled page resumes it.
    const successPath = returnUrls?.successPath ?? "/checkout/return";
    const cancelPath = returnUrls?.cancelPath ?? "/checkout/cancelled";
    const successUrl = `${baseUrl}${successPath}?reservation=${reservation.id}`;
    const cancelUrl = `${baseUrl}${cancelPath}?reservation=${reservation.id}`;
    const { url, sessionId } =
      collector.kind === "processor"
        ? await openProcessorCheckout({
            storeId: store.id,
            processor: collector.processor,
            paymentId,
            amountMinor: chargeCents,
            currency,
            description: `Reservation #${reservation.number}`,
            customer: { email: reservation.customerEmail, name: reservation.customerName },
            returnUrl: successUrl,
            cancelUrl,
            locale,
          })
        : await createCheckoutSession({
            stripeAccountId: collector.accountId,
            reservationId: reservation.id,
            reservationNumber: reservation.number,
            customerEmail: reservation.customerEmail,
            customerName: reservation.customerName,
            lineItems,
            depositAmount: toStripeCents(totals.deposit, currency),
            currency,
            successUrl,
            cancelUrl,
            locale,
            applicationFeeAmount: feePlan?.applicationFeeCents,
            feeMetadata: feePlan
              ? buildFeeMetadata(feePlan, {
                  insuranceShareMinor: insuranceShareMinor ?? 0,
                  paymentKind: "rental",
                  reservationId: reservation.id,
                  storeId: store.id,
                })
              : undefined,
            checkoutFlow: "storefront_checkout",
          });
    createdSessionId = sessionId;

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.insert(payments).values({
        id: paymentId,
        reservationId: reservation.id,
        amount: chargedAmount.toFixed(2),
        type: "rental",
        method,
        status: "pending",
        checkoutSessionId: sessionId,
        // Where the session was opened: its lifecycle is read there.
        ...openedWith,
        origin: "checkout",
        currency,
        notes: isPartialPayment ? `Acompte ${depositPercentage}%` : null,
        createdAt: now,
        updatedAt: now,
      });
      await markReservation(tx, { id: reservation.id, storeId: store.id });

      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: reservation.id,
        activityType: "payment_initiated",
        description: null,
        metadata: {
          checkoutSessionId: sessionId,
          amount: chargedAmount,
          fullAmount: totals.total,
          depositPercentage,
          isPartialPayment,
          currency,
          method,
        },
        createdAt: now,
      });
    });

    // Deferred like the reservation-created event, so the funnel keeps its order.
    runAfterResponse(() =>
      captureProductServerEvent({
        distinctId: reservation.customerId,
        event: productAnalyticsEvents.checkoutPaymentStarted,
        properties: {
          feature: "checkout",
          surface: "storefront",
          store_id: store.id,
          reservation_id: reservation.id,
          customer_id: reservation.customerId,
          source: "storefront_checkout",
          payment_provider: provider,
          payment_mode: isPartialPayment ? "partial" : "full",
          deposit_percentage: depositPercentage,
          amount_cents: toAnalyticsAmountCents(chargedAmount),
          total_amount_cents: toAnalyticsAmountCents(totals.total),
          application_fee_cents: feePlan?.applicationFeeCents ?? 0,
          reservation_fee_cents: feePlan?.reservationFeeCents ?? 0,
          currency,
        },
      }),
    );

    return url;
  } catch (error) {
    if (createdSessionId) {
      const { state } = await readCheckoutSessionState(
        openedBy(collector, store.id, createdSessionId),
        { expire: true },
      );
      if (state !== "expired") {
        log.error({
          checkout: {
            event: "failed_checkout_expiration_failed",
            reservationId: reservation.id,
            state,
          },
        });
      }
    }
    log.error({
      checkout: {
        event: "session_failed",
        provider,
        storeId: store.id,
        reservationId: reservation.id,
        error: error instanceof Error ? error.message : String(error),
      },
    });
    return null;
  }
};
