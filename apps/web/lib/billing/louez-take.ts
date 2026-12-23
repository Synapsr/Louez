import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";

import { db, payments, reservations, subscriptions } from "@louez/db";

import { reservationTotalsMinor } from "@/lib/billing-sync/money";
import { paymentKind } from "@/lib/billing-sync/snapshots/reservation-payments";
import {
  getStoreBilling,
  planStripeFees,
  readActiveReservationFeeRows,
  readFeeAtSourceFacts,
} from "@/lib/pay-as-you-go/metering";
import { planInForceSlug } from "@/lib/plan-limits";

import {
  type FeeScheme,
  type LouezTake,
  feeSchemeOf,
  offlinePaymentTake,
  onlinePaymentTake,
  plannedLegacyTake,
  pricingLabel,
  recordedLegacyTake,
  serviceReservationTake,
} from "./louez-take-core";
import { type EffectivePolicy, getEffectivePolicy } from "./policy";

// What Louez gets from a store's transactions, for the platform's Discord channel
// (lib/discord/platform-notifications.ts). The rules are louez-take-core.ts; this
// reads their facts.

export type StorePricing = {
  /** The tag after the store's name: its plan in force, else its tariff. */
  readonly label: string;
  readonly scheme: FeeScheme;
  readonly policy: EffectivePolicy;
};

/** The store's plan and tariff now, from its subscription row and its policy in force. */
export async function readStorePricing(storeId: string): Promise<StorePricing> {
  const [row, policy] = await Promise.all([
    db.query.subscriptions.findFirst({
      where: eq(subscriptions.storeId, storeId),
      columns: { billingMode: true, planSlug: true, status: true, stripeSubscriptionId: true },
    }),
    getEffectivePolicy(storeId, new Date()),
  ]);
  const scheme = feeSchemeOf(policy);
  return { label: pricingLabel(planInForceSlug(row), scheme), scheme, policy };
}

/** The reservation's total and insurance in minor units, and where it was booked. */
async function readReservationTotals(storeId: string, reservationId: string) {
  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)),
    columns: {
      currency: true,
      source: true,
      totalAmount: true,
      subtotalAmount: true,
      deliveryFee: true,
      discountAmount: true,
      subtotalExclTax: true,
      taxAmount: true,
      tulipInsuranceAmount: true,
    },
    with: {
      items: { columns: { productId: true, taxRate: true, totalPrice: true } },
      store: { columns: { settings: true } },
    },
  });
  if (!reservation) return null;
  return {
    source: reservation.source,
    ...reservationTotalsMinor({
      reservation,
      storeSettings: reservation.store.settings,
      items: reservation.items,
    }),
  };
}

/**
 * What Louez gets from a reservation: under the legacy code, its recorded rows or the
 * fee its planner would take now; under the billing service, fees.md §8 on its total.
 * Null when the store pays no fee; unknown when its policy is (fail closed).
 */
export async function louezTakeOnReservation(
  storeId: string,
  reservationId: string,
  pricing: StorePricing,
): Promise<LouezTake | null> {
  const { scheme, policy } = pricing;
  if (scheme.kind === "free") return null;
  if (scheme.kind === "unknown") return { state: "unknown" };
  const totals = await readReservationTotals(storeId, reservationId);
  if (!totals) return { state: "unknown" };

  if (scheme.kind === "legacy") {
    const recorded = recordedLegacyTake(await readActiveReservationFeeRows(reservationId));
    if (recorded) return recorded;
    const billing = await getStoreBilling(storeId);
    const plan = await planStripeFees({
      storeId,
      reservationId,
      chargeCents: totals.totalInclTaxMinor,
      billing,
      includeMarketplaceFee: totals.source === "marketplace",
    });
    return plannedLegacyTake({
      plannedMinor: plan.applicationFeeCents,
      onPayAsYouGo: billing.billingMode === "pay_as_you_go",
      freeReservationsRemaining: billing.freeReservationsRemaining,
    });
  }

  return serviceReservationTake(policy.terms, {
    totalInclTaxMinor: totals.totalInclTaxMinor,
    insuranceMinor: totals.insuranceMinor,
    currency: totals.currency,
    facts: await readFeeAtSourceFacts(storeId, reservationId),
  });
}

/**
 * What Louez gets from a payment: the fee Stripe took at source on an online one; on
 * one recorded by hand, its commission under a `percent` policy, or its reservation's
 * fee under a tariff per reservation.
 */
export async function louezTakeOnPayment(
  storeId: string,
  paymentId: string,
  currency: string,
  pricing: StorePricing,
): Promise<LouezTake | null> {
  const keptFrom = alias(payments, "kept_from");
  const [payment] = await db
    .select({
      id: payments.id,
      reservationId: payments.reservationId,
      keptFrom: keptFrom.type,
      type: payments.type,
      method: payments.method,
      origin: payments.origin,
      paymentRequestId: payments.paymentRequestId,
      grossMinor: payments.grossMinor,
      insuranceShareMinor: payments.insuranceShareMinor,
      appFeeMetadataVersion: payments.appFeeMetadataVersion,
      appFeeTotalMinor: payments.appFeeTotalMinor,
    })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .leftJoin(keptFrom, eq(keptFrom.id, payments.retainedFromPaymentId))
    .where(and(eq(payments.id, paymentId), eq(reservations.storeId, storeId)))
    .limit(1);
  if (!payment) return { state: "unknown" };
  // A late fee kept from a capture: the capture's own payment carries the commission.
  if (payment.keptFrom === "deposit_capture") return null;
  if (payment.method === "stripe") return onlinePaymentTake(payment, pricing.scheme);

  switch (pricing.scheme.kind) {
    case "free":
      return null;
    case "unknown":
      return { state: "unknown" };
    case "legacy":
    case "per_reservation":
      return louezTakeOnReservation(storeId, payment.reservationId, pricing);
    case "percent":
      if (payment.grossMinor === null) return { state: "unknown" };
      return offlinePaymentTake(pricing.policy.terms, {
        grossMinor: payment.grossMinor,
        currency,
        // A payment recorded by hand is neither an extension nor a custom request.
        kind: paymentKind(payment, {
          customRequestIds: new Set(),
          extensionPaymentIds: new Set(),
        }),
        insuranceShareMinor: payment.insuranceShareMinor ?? 0,
      });
  }
}
