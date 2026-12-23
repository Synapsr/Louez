import type { DeliverySettings, DistanceUnit } from "@louez/types";

import { validateDelivery } from "@/lib/utils/geo";

/**
 * A delivery past the store's maximum distance, in the back office: the
 * owner may deliver anyway (they set the fee themselves), the storefront never.
 * `beyondRangeFee` is that fee, present only once the owner accepted.
 */

/** Whether a leg's distance check lets the creation through. */
export function acceptsDeliveryDistance(
  validation: { valid: boolean; errorKey?: string },
  beyondRangeFee: number | undefined,
): boolean {
  if (validation.valid) return true;
  // Only the distance itself can be overridden: a store that does not deliver still refuses.
  return beyondRangeFee !== undefined && validation.errorKey === "errors.deliveryTooFar";
}

/**
 * Why the store's delivery, as its lock reads it, refuses the measured legs:
 * the first one past its maximum distance, or any when it delivers no more.
 * Null when they go through. A leg not to check is null.
 */
export function refuseDeliveryDistances({
  outboundDistanceKm,
  returnDistanceKm,
  settings,
  beyondRangeFee,
}: {
  outboundDistanceKm: number | null;
  returnDistanceKm: number | null;
  settings: DeliverySettings | undefined;
  beyondRangeFee?: number;
}): { error: string; errorParams?: { maxDistance: number; unit: DistanceUnit } } | null {
  const legs = [
    { distanceKm: outboundDistanceKm, tooFar: "errors.deliveryTooFar" },
    { distanceKm: returnDistanceKm, tooFar: "errors.returnAddressTooFar" },
  ];
  for (const { distanceKm, tooFar } of legs) {
    if (distanceKm === null) continue;
    if (!settings?.enabled) return { error: "errors.deliveryNotEnabled" };
    const validation = validateDelivery(distanceKm, settings);
    if (!acceptsDeliveryDistance(validation, beyondRangeFee)) {
      return { error: tooFar, errorParams: validation.errorParams };
    }
  }
  return null;
}

/** The reservation's delivery fee: the owner's for an accepted delivery past the distance. */
export function resolveDeliveryFee({
  hasAnyDelivery,
  beyondRangeFee,
  computedFee,
}: {
  hasAnyDelivery: boolean;
  beyondRangeFee: number | undefined;
  computedFee: () => number;
}): number {
  if (!hasAnyDelivery) return 0;
  return beyondRangeFee ?? computedFee();
}
