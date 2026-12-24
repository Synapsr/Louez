import type { DeliverySettings, DistanceRate, DistanceUnit } from '@louez/types'
import {
  distanceInUnit,
  getDistanceUnit,
  getPricePerDistanceUnit,
  toMeasuredKm,
  type CartDeliveryPolicyKind,
} from '@louez/utils'

/**
 * Convert degrees to radians
 */
function toRadians(degrees: number): number {
  return degrees * (Math.PI / 180)
}

/**
 * Calculate distance between two points using Haversine formula, to the metre
 * as the server measures a route: both price an address alike.
 * @param lat1 - Latitude of point 1
 * @param lon1 - Longitude of point 1
 * @param lat2 - Latitude of point 2
 * @param lon2 - Longitude of point 2
 * @returns Distance in kilometers
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371 // Earth's radius in km

  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return toMeasuredKm(R * c)
}

// ---------------------------------------------------------------------------
// Per-leg fee calculation (new model)
// ---------------------------------------------------------------------------

/** A distance in hundredths of its unit: what it is shown and priced by. */
const toHundredths = (distance: number): number => Math.round(distance * 100)

/** API prices hold up to four decimals. */
const PRICE_UNITS = 10_000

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
  tariff: DistanceRate & Pick<DeliverySettings, 'minimumFee' | 'freeDistance'>
): number {
  const free = toHundredths(tariff.freeDistance ?? 0)
  const charged = toHundredths(distance) - free
  if (free > 0 && charged <= 0) return 0
  // Hundredths of the unit by ten-thousandths of the currency: divided once, into cents.
  const price = Math.round(getPricePerDistanceUnit(tariff) * PRICE_UNITS)
  const feeCents = Math.round((charged * price) / PRICE_UNITS)
  return Math.max(feeCents, Math.round(tariff.minimumFee * 100)) / 100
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
export function calculateLegFee(
  distanceKm: number,
  settings: DeliverySettings
): number {
  return calculateDistanceFee(distanceInUnit(distanceKm, getDistanceUnit(settings)), settings)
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
  orderSubtotal: number
): { outboundFee: number; returnFee: number; totalFee: number } {
  // Free delivery threshold applies to total order
  if (isFreeDelivery(orderSubtotal, settings)) {
    return { outboundFee: 0, returnFee: 0, totalFee: 0 }
  }

  const outboundFee =
    outboundDistanceKm !== null ? calculateLegFee(outboundDistanceKm, settings) : 0
  const returnFee =
    returnDistanceKm !== null ? calculateLegFee(returnDistanceKm, settings) : 0

  return {
    outboundFee,
    returnFee,
    totalFee: Math.round((outboundFee + returnFee) * 100) / 100,
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validate if delivery is possible for given distance, compared in the store's unit
 * @param distanceKm - Measured distance in kilometers
 * @param settings - Delivery settings from store
 * @returns Validation result with i18n error key if invalid
 */
export function validateDelivery(
  distanceKm: number,
  settings: DeliverySettings
): {
  valid: boolean
  errorKey?: string
  errorParams?: { maxDistance: number; unit: DistanceUnit }
} {
  if (!settings.enabled) {
    return { valid: false, errorKey: 'errors.deliveryNotEnabled' }
  }

  const unit = getDistanceUnit(settings)
  if (
    settings.maximumDistance !== null &&
    distanceInUnit(distanceKm, unit) > settings.maximumDistance
  ) {
    return {
      valid: false,
      errorKey: 'errors.deliveryTooFar',
      errorParams: { maxDistance: settings.maximumDistance, unit },
    }
  }

  return { valid: true }
}

/**
 * An order's amount to the cent, as the server totals it: 10.10 + 10.20 is
 * 20.30, not the 20.299999999999997 a form's sum of floats gives.
 */
const roundToCent = (amount: number): number => Math.round(amount * 100) / 100

/**
 * Check if free delivery applies for given order
 * @param orderSubtotal - Order subtotal
 * @param settings - Delivery settings from store
 * @returns True if free delivery applies
 */
export function isFreeDelivery(
  orderSubtotal: number,
  settings: DeliverySettings
): boolean {
  return (
    settings.freeDeliveryThreshold !== null &&
    roundToCent(orderSubtotal) >= settings.freeDeliveryThreshold
  )
}

/**
 * Whether an order meets the minimum for delivery. Only a delivery the
 * customer chooses has one: the cart's policy is optional
 * (`resolveCartDeliveryPolicy`), whatever the store's own mode. A delivery the
 * order must take, by the store's mode or its products, has none.
 */
export function isDeliveryOrderAmountEligible(
  orderSubtotal: number,
  settings: DeliverySettings,
  policy: CartDeliveryPolicyKind
): boolean {
  return (
    policy !== 'optional' ||
    settings.minimumOrderAmountForDelivery == null ||
    roundToCent(orderSubtotal) >= settings.minimumOrderAmountForDelivery
  )
}
