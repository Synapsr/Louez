import type { platformFees } from "@louez/db";

import type { PaymentKind } from "@/lib/billing-sync/fee-metadata";
import { currencyExponent } from "@/lib/billing-sync/money";
import type { FeeAtSourceFacts } from "@/lib/pay-as-you-go/metering";
import type { PlanRow } from "@/lib/plan-limits";
import { getPlan } from "@/lib/plans";

import { type FeePolicy, feeAtSource } from "./fees";
import type { EffectivePolicy } from "./policy";

// What Louez gets from a store's transaction, as the platform's Discord channel shows
// it (lib/discord/platform-notifications.ts). Pure: louez-take.ts reads the facts, and
// every amount comes from the fee code (fees.ts, the legacy planner), never a copy.

/**
 * How Louez is paid by a store, from its policy in force (README §8.3):
 * - `legacy`: Louez's legacy code bills it, per reservation;
 * - `per_reservation`: the billing service bills it per reservation (`per-rental/1`,
 *   the legacy tariff once the service bills it, fees.md §10.3);
 * - `percent`: the billing service takes a commission (`commission/1`);
 * - `free`: nobody bills it a fee, or billing is off (a self-hosted instance);
 * - `unknown`: a new store with no policy in force: it fails closed (README §8.3).
 */
export type FeeScheme =
  | { readonly kind: "legacy" }
  | { readonly kind: "per_reservation" }
  | { readonly kind: "percent"; readonly rateBps: number }
  | { readonly kind: "free" }
  | { readonly kind: "unknown" };

export type SchemePolicy = Pick<EffectivePolicy, "source" | "legacyBillingApplies" | "terms">;

export function feeSchemeOf(policy: SchemePolicy): FeeScheme {
  if (policy.source === "built_in") return { kind: "free" };
  if (policy.legacyBillingApplies) return { kind: "legacy" };
  if (policy.source === "fail_closed") return { kind: "unknown" };
  if (policy.terms.invoicing !== "service") return { kind: "free" };
  const fee = policy.terms.applicationFee;
  if (fee.kind === "percent") return { kind: "percent", rateBps: fee.rateBps };
  if (fee.kind === "per_reservation") return { kind: "per_reservation" };
  return { kind: "free" };
}

/** A rate in basis points as French writes it: 400 → "4 %", 250 → "2,5 %". */
export function formatRate(rateBps: number): string {
  return `${String(rateBps / 100).replace(".", ",")} %`;
}

/** A plan's display name: "Pro", "Ultra". */
export function planName(planSlug: PlanRow["planSlug"]): string {
  return getPlan(planSlug)?.name ?? planSlug;
}

/** The tag of a store whose plan and tariff could not be read, or fail closed. */
export const UNKNOWN_PRICING_LABEL = "Tarif inconnu";

/**
 * The tag after the store's name: its plan when one is in force (planInForce, which
 * the caller checked), otherwise its tariff.
 */
export function pricingLabel(planSlug: PlanRow["planSlug"] | null, scheme: FeeScheme): string {
  if (planSlug) return planName(planSlug);
  switch (scheme.kind) {
    case "legacy":
    case "per_reservation":
      return "Ancien tarif";
    case "percent":
      return formatRate(scheme.rateBps);
    case "free":
      return "Sans frais";
    case "unknown":
      return UNKNOWN_PRICING_LABEL;
  }
}

/**
 * What Louez gets from one transaction, in minor units of its currency:
 * - `taken`: Stripe took it at source;
 * - `due`: billed later, at month end;
 * - `free`: a free reservation of the store's welcome allowance;
 * - `unknown`: it cannot be known here (see each producer).
 */
export type LouezTake =
  | { readonly state: "taken" | "due"; readonly minor: number }
  | { readonly state: "free" | "unknown" };

/** A payment Stripe took: the fee Louez asked for at source, from its fee metadata. */
export type OnlinePaymentFee = {
  readonly appFeeMetadataVersion: number | null;
  readonly appFeeTotalMinor: number | null;
};

/**
 * The fee taken at source on an online payment, as its `app_fee_*` columns copy the
 * session's fee metadata. A session that carried none took nothing for a store
 * without fees (null), and is unknown otherwise (a session older than fee metadata).
 */
export function onlinePaymentTake(payment: OnlinePaymentFee, scheme: FeeScheme): LouezTake | null {
  if (payment.appFeeMetadataVersion === null) {
    return scheme.kind === "free" ? null : { state: "unknown" };
  }
  return { state: "taken", minor: Math.max(0, payment.appFeeTotalMinor ?? 0) };
}

/** A reservation's legacy fee rows (`res:` and `mkt:`) that are not voided or reversed. */
export type LegacyFeeRow = Pick<
  typeof platformFees.$inferSelect,
  "source" | "status" | "amountCents"
>;

/**
 * A reservation Louez's legacy code already recorded: what its rows say. Null when it
 * has none yet, for the caller to plan the fee.
 */
export function recordedLegacyTake(rows: readonly LegacyFeeRow[]): LouezTake | null {
  if (rows.length === 0) return null;
  const minor = rows.reduce((sum, row) => sum + row.amountCents, 0);
  if (minor === 0 && rows.some((row) => row.source === "free")) return { state: "free" };
  if (rows.every((row) => row.status === "collected")) return { state: "taken", minor };
  return { state: "due", minor };
}

/**
 * A reservation the legacy code has not recorded yet: the fee its planner would take
 * (planStripeFees). It plans 0 while the store has free reservations left.
 */
export function plannedLegacyTake(input: {
  readonly plannedMinor: number;
  readonly onPayAsYouGo: boolean;
  readonly freeReservationsRemaining: number;
}): LouezTake {
  if (input.plannedMinor === 0 && input.onPayAsYouGo && input.freeReservationsRemaining > 0) {
    return { state: "free" };
  }
  return { state: "due", minor: input.plannedMinor };
}

/**
 * A reservation the billing service bills (fees.md §10): what fees.md §8 computes on
 * its whole total, insurance share and marketplace fee included. Under `commission/1`
 * it is the `uncollected` line of a reservation nothing was paid on yet; under
 * `per-rental/1`, the policy's fee per reservation. The reservation is not billable
 * yet in this estimate: it is the fee it will owe, not the part Stripe can still take.
 */
export function serviceReservationTake(
  terms: FeePolicy,
  input: {
    readonly totalInclTaxMinor: number;
    readonly insuranceMinor: number;
    readonly currency: string;
    readonly facts: FeeAtSourceFacts;
  },
): LouezTake {
  const fee = feeAtSource(terms, {
    chargeMinor: input.totalInclTaxMinor,
    currency: input.currency,
    kind: "rental",
    insuranceShareMinor: input.insuranceMinor,
    ...input.facts,
    reservationAlreadyBillable: false,
  });
  return { state: "due", minor: fee.totalMinor };
}

/**
 * A payment recorded by hand under a `percent` policy: its `pay` line (fees.md
 * §10.2), the commission on its gross less its insurance share, for the kinds the
 * policy names. fees.md §8 computes it, with no marketplace part: that one belongs to
 * the reservation.
 */
export function offlinePaymentTake(
  terms: FeePolicy,
  payment: {
    readonly grossMinor: number;
    readonly currency: string;
    readonly kind: PaymentKind;
    readonly insuranceShareMinor: number;
  },
): LouezTake {
  const fee = feeAtSource(terms, {
    chargeMinor: payment.grossMinor,
    currency: payment.currency,
    kind: payment.kind,
    insuranceShareMinor: payment.insuranceShareMinor,
    isMarketplace: false,
    marketplaceWaived: false,
    marketplaceAlreadyTaken: false,
    reservationAlreadyBillable: false,
    reservationFeeAlreadyTaken: false,
  });
  return { state: "due", minor: fee.reservationMinor };
}

/** An amount in minor units as the messages write money: "4.00 EUR". */
export function formatMinor(minor: number, currency: string): string {
  const exponent = currencyExponent(currency);
  return `${(minor / 10 ** exponent).toFixed(exponent)} ${currency.toUpperCase()}`;
}

/**
 * The bold part of a Discord line: what Louez got or will get. Empty when it gets
 * nothing, so a store on a plan or without fees keeps its line as it was.
 */
export function formatLouezTake(take: LouezTake | null, currency: string): string {
  if (!take) return "";
  switch (take.state) {
    case "taken":
      return take.minor > 0 ? ` · **Louez a récupéré ${formatMinor(take.minor, currency)}**` : "";
    case "due":
      return take.minor > 0 ? ` · **Louez récupérera ${formatMinor(take.minor, currency)}**` : "";
    case "free":
      return " · **Louez : réservation offerte**";
    case "unknown":
      return " · **Louez : montant inconnu**";
  }
}
