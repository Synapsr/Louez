import type { DeliverySettings, DistanceUnit } from "@louez/types";
import { validateDelivery } from "@louez/utils";

/**
 * A delivery past the store's maximum distance, in the back office: the
 * owner may deliver anyway, at the store's rates over the real distance or at
 * the fee they set (`resolveDeliveryFee`), the storefront never.
 */

/** Whether a leg's distance check lets the creation through. */
export function acceptsDeliveryDistance(
  validation: { valid: boolean; errorKey?: string },
  beyondRangeAccepted: boolean | undefined,
): boolean {
  if (validation.valid) return true;
  // Only the distance itself can be overridden: a store that does not deliver still refuses.
  return beyondRangeAccepted === true && validation.errorKey === "errors.deliveryTooFar";
}

/** An address leg about to be priced. */
export interface MeasuredLeg {
  /** Null when no route could be measured to it. */
  distanceKm: number | null;
  /** Whether it goes to another place than the one it was booked with: always, for a new booking. */
  moved: boolean;
}

/**
 * Why the store's delivery, as its lock reads it, refuses to price these legs;
 * null when they go through. A moved leg is refused past the maximum distance,
 * or when the store delivers no more. One left where it was booked is not: the
 * owner may have accepted it past the maximum, or the store may have shortened
 * it since. Moved or not, a leg without a distance would be priced at nothing:
 * it is always refused. A leg at the store is null.
 */
export function refuseDeliveryDistances({
  outboundLeg,
  returnLeg,
  settings,
  beyondRangeAccepted,
}: {
  outboundLeg: MeasuredLeg | null;
  returnLeg: MeasuredLeg | null;
  settings: DeliverySettings | undefined;
  beyondRangeAccepted?: boolean;
}): { error: string; errorParams?: { maxDistance: number; unit: DistanceUnit } } | null {
  const legs = [
    { leg: outboundLeg, tooFar: "errors.deliveryTooFar" },
    { leg: returnLeg, tooFar: "errors.returnAddressTooFar" },
  ];
  for (const { leg, tooFar } of legs) {
    if (!leg) continue;
    if (leg.moved && !settings?.enabled) return { error: "errors.deliveryNotEnabled" };
    // The leg has its place, checked before: the store has none to measure from.
    if (leg.distanceKm === null) return { error: "errors.storeCoordinatesNotConfigured" };
    if (!leg.moved || !settings) continue;
    const validation = validateDelivery(leg.distanceKm, settings);
    if (!acceptsDeliveryDistance(validation, beyondRangeAccepted)) {
      return { error: tooFar, errorParams: validation.errorParams };
    }
  }
  return null;
}
