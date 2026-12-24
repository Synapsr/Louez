import type { DeliverySettings } from "@louez/types";

import {
  calculateDistanceFee,
  isDeliveryOrderAmountEligible,
  isFreeDelivery,
} from "@/lib/utils/geo";

export type DeliverySimulation =
  /** The address is beyond the store's radius. */
  | { kind: "tooFar" }
  /** The order is under the amount the store delivers from. */
  | { kind: "minimumOrder" }
  /** Nothing to pay, as checkout says it: the free delivery amount reached, or a trip within the free distance. */
  | { kind: "free" }
  /** The trip costs the store's minimum fee. */
  | { kind: "minimumFee"; fee: number }
  /** The trip costs its distance beyond the free one, in the store's unit. */
  | { kind: "perUnit"; fee: number; chargedDistance: number };

/** What a customer would pay for one trip of this distance, in the store's unit, decided in checkout's order. */
export const simulateDelivery = (
  settings: DeliverySettings,
  { distance, orderTotal }: { distance: number; orderTotal: number },
): DeliverySimulation => {
  if (settings.maximumDistance !== null && distance > settings.maximumDistance) {
    return { kind: "tooFar" };
  }
  if (
    settings.mode === "optional" &&
    !isDeliveryOrderAmountEligible(orderTotal, settings, "optional")
  ) {
    return { kind: "minimumOrder" };
  }

  const fee = isFreeDelivery(orderTotal, settings) ? 0 : calculateDistanceFee(distance, settings);
  if (fee === 0) return { kind: "free" };
  if (fee === settings.minimumFee) return { kind: "minimumFee", fee };
  const chargedDistance = Math.round((distance - (settings.freeDistance ?? 0)) * 100) / 100;
  return { kind: "perUnit", fee, chargedDistance };
};
