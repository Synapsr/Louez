import type { DeliverySettings, DistanceRate, DistanceUnit } from "@louez/types";

import type { CartDeliveryPolicyKind } from "./delivery-availability";
import { distanceInUnit, getDistanceUnit, getPricePerDistanceUnit } from "./distance";
import { roundToMinorUnit } from "./pricing/tax";

/** A distance in hundredths of its unit: what it is shown and priced by. */
const toHundredths = (distance: number): number => Math.round(distance * 100);

/** API prices hold up to four decimals. */
const PRICE_UNITS = 10_000;

/** The minimum of a leg as it is charged: 1.005 is 1.01, where a float's product reads 1.00. */
const minimumFeeOf = (settings: Pick<DeliverySettings, "minimumFee">): number =>
  roundToMinorUnit(settings.minimumFee);

/**
 * The fee of a leg from its distance in the store's unit, as it is shown.
 * Within the store's free distance it costs nothing; beyond it, only the rest
 * is charged at the store's rate, the minimum fee at least.
 *
 * Computed in whole hundredths of the unit and ten-thousandths of the
 * currency: half a cent rounds up, whatever a float would make of it.
 */
export function calculateDistanceFee(
  distance: number,
  tariff: DistanceRate & Pick<DeliverySettings, "minimumFee" | "freeDistance">,
): number {
  const free = toHundredths(tariff.freeDistance ?? 0);
  const charged = toHundredths(distance) - free;
  if (free > 0 && charged <= 0) return 0;
  // Hundredths of the unit by ten-thousandths of the currency: divided once, into cents.
  const price = Math.round(getPricePerDistanceUnit(tariff) * PRICE_UNITS);
  const feeCents = Math.round((charged * price) / PRICE_UNITS);
  return Math.max(feeCents / 100, minimumFeeOf(tariff));
}

/**
 * Calculate fee for a single delivery leg (outbound or return).
 * The free distance and the minimum fee are applied per leg. The store's rate is
 * read in its own unit, over the distance shown in that unit.
 *
 * @param distanceKm - Measured distance in kilometers for this leg
 * @param settings - Delivery settings from store
 * @returns Fee for this leg in store currency
 */
export function calculateLegFee(distanceKm: number, settings: DeliverySettings): number {
  return calculateDistanceFee(distanceInUnit(distanceKm, getDistanceUnit(settings)), settings);
}

/**
 * Calculate total delivery fee for both legs.
 * Free delivery threshold applies to the total order subtotal.
 * Each leg beyond the free distance has the minimum fee applied independently.
 *
 * @param outboundDistanceKm - Store → outbound address (null if at store)
 * @param returnDistanceKm - Store → return address (null if at store)
 * @param settings - Delivery settings from store
 * @param orderSubtotal - Order subtotal for free delivery threshold check
 * @returns Per-leg and total fees
 */
export function calculateTotalDeliveryFee(
  outboundDistanceKm: number | null,
  returnDistanceKm: number | null,
  settings: DeliverySettings,
  orderSubtotal: number,
): { outboundFee: number; returnFee: number; totalFee: number } {
  // Free delivery threshold applies to total order
  if (isFreeDelivery(orderSubtotal, settings)) {
    return { outboundFee: 0, returnFee: 0, totalFee: 0 };
  }

  const outboundFee =
    outboundDistanceKm !== null ? calculateLegFee(outboundDistanceKm, settings) : 0;
  const returnFee = returnDistanceKm !== null ? calculateLegFee(returnDistanceKm, settings) : 0;

  return {
    outboundFee,
    returnFee,
    totalFee: Math.round((outboundFee + returnFee) * 100) / 100,
  };
}

/** What each leg measures, in kilometres: null for one at the store. */
export interface DeliveryDistances {
  outboundKm: number | null;
  returnKm: number | null;
}

/**
 * Whether the store's rates could ask something for this order's delivery: not
 * where it makes none any more, nor where it is included or free however far
 * the address is (`deliveryPriceBeforeAddress`). Only then does the fee need
 * the distance.
 */
export const chargesDelivery = (
  settings: DeliverySettings | null | undefined,
  orderSubtotal: number,
): settings is DeliverySettings => {
  if (!settings?.enabled) return false;
  const { kind } = deliveryPriceBeforeAddress(settings, orderSubtotal);
  return kind !== "included" && kind !== "free";
};

/** What the store's rates, as they are now, ask for these legs. */
export const automaticDeliveryFee = (
  { outboundKm, returnKm }: DeliveryDistances,
  settings: DeliverySettings | null | undefined,
  orderSubtotal: number,
): number =>
  chargesDelivery(settings, orderSubtotal)
    ? calculateTotalDeliveryFee(outboundKm, returnKm, settings, orderSubtotal).totalFee
    : 0;

/**
 * The fee a reservation pays for its delivery. An amount the store set by hand
 * (`reservations.delivery_fee_manual`) comes before its rates, its free
 * distance and its free delivery amount, and stays whatever changes around it.
 * It goes with the delivery alone: once no leg goes to an address, nothing is
 * paid and nothing is set by hand. The one rule of the creation, the edit, the
 * quote, the API and the forms that show them.
 */
export const resolveDeliveryFee = ({
  hasAddressLeg,
  manualFee,
  automaticFee,
}: {
  hasAddressLeg: boolean;
  /** Null: the store left the fee to its rates. */
  manualFee: number | null;
  automaticFee: () => number;
}): { fee: number; isManual: boolean } => {
  if (!hasAddressLeg) return { fee: 0, isManual: false };
  return manualFee === null
    ? { fee: automaticFee(), isManual: false }
    : { fee: manualFee, isManual: true };
};

/**
 * Validate if delivery is possible for given distance, compared in the store's unit
 * @param distanceKm - Measured distance in kilometers
 * @param settings - Delivery settings from store
 * @returns Validation result with i18n error key if invalid
 */
export function validateDelivery(
  distanceKm: number,
  settings: DeliverySettings,
): {
  valid: boolean;
  errorKey?: string;
  errorParams?: { maxDistance: number; unit: DistanceUnit };
} {
  if (!settings.enabled) {
    return { valid: false, errorKey: "errors.deliveryNotEnabled" };
  }

  const unit = getDistanceUnit(settings);
  if (
    settings.maximumDistance !== null &&
    distanceInUnit(distanceKm, unit) > settings.maximumDistance
  ) {
    return {
      valid: false,
      errorKey: "errors.deliveryTooFar",
      errorParams: { maxDistance: settings.maximumDistance, unit },
    };
  }

  return { valid: true };
}

/**
 * An order's amount to the cent, as the server totals it: 10.10 + 10.20 is
 * 20.30, not the 20.299999999999997 a form's sum of floats gives.
 */
const roundToCent = (amount: number): number => Math.round(amount * 100) / 100;

/**
 * Check if free delivery applies for given order
 * @param orderSubtotal - Order subtotal
 * @param settings - Delivery settings from store
 * @returns True if free delivery applies
 */
export function isFreeDelivery(orderSubtotal: number, settings: DeliverySettings): boolean {
  return (
    settings.freeDeliveryThreshold !== null &&
    roundToCent(orderSubtotal) >= settings.freeDeliveryThreshold
  );
}

/** What a leg to an address costs, as far as it is known before the address is. */
export type DeliveryPrice =
  /** The store includes its deliveries. */
  | { kind: "included" }
  /** Free, however far the address is. */
  | { kind: "free" }
  /** Free up to this distance, in the store's unit. */
  | { kind: "freeDistance"; distance: number }
  /** The same amount, however far the address is. */
  | { kind: "flat"; fee: number }
  /** The store's price per kilometre or per mile. */
  | { kind: "rate"; pricePerUnit: number };

/**
 * The price of a leg announced before its address is known: the one rule of
 * every place that says it (the checkout, the store's about page, the demos).
 * Free when no distance could cost anything: the order reached the free
 * delivery amount, or the store charges neither a distance nor a minimum.
 * Otherwise the distance it offers, else its price per unit, which only a
 * minimum fee replaces when there is none.
 */
export const deliveryPriceBeforeAddress = (
  settings: DeliverySettings,
  orderSubtotal: number,
): DeliveryPrice => {
  const pricePerUnit = getPricePerDistanceUnit(settings);
  const minimumFee = minimumFeeOf(settings);
  if (settings.mode === "included") return { kind: "included" };
  if (isFreeDelivery(orderSubtotal, settings) || (pricePerUnit === 0 && minimumFee === 0)) {
    return { kind: "free" };
  }
  if (settings.freeDistance) return { kind: "freeDistance", distance: settings.freeDistance };
  return pricePerUnit === 0 ? { kind: "flat", fee: minimumFee } : { kind: "rate", pricePerUnit };
};

/**
 * Whether an order meets the minimum for delivery. Only a delivery the
 * customer chooses has one: the cart's policy is optional
 * (`resolveCartDeliveryPolicy`), whatever the store's own mode. A delivery the
 * order must take, by the store's mode or its products, has none.
 */
export function isDeliveryOrderAmountEligible(
  orderSubtotal: number,
  settings: DeliverySettings,
  policy: CartDeliveryPolicyKind,
): boolean {
  return (
    policy !== "optional" ||
    settings.minimumOrderAmountForDelivery == null ||
    roundToCent(orderSubtotal) >= settings.minimumOrderAmountForDelivery
  );
}
