import type { StoreSettings } from "@louez/types";

import { getEffectiveReservationMode } from "@/lib/reservation-mode";
import { hasFreeCancellation } from "@/lib/utils/util.cancellation-policy";

export type StoreReassuranceKey =
  | "instantConfirmation"
  | "requestConfirmation"
  | "securePayment"
  | "localPickup"
  | "localPickupOrDelivery"
  | "freeCancellation";

export interface StoreReassuranceInput {
  settings:
    | Pick<StoreSettings, "reservationMode" | "currency" | "delivery" | "cancellationPolicy">
    | null
    | undefined;
  stripeAccountId?: string | null;
  stripeChargesEnabled?: boolean | null;
  paymentProcessor: string | null;
  /** A demo store (lib/demo) takes its simulated payments online. */
  demoVertical?: string | null;
}

/**
 * The one reassurance line of the home page, derived from what the store
 * actually does: instant confirmation and secure payment only when a payment
 * can be opened (payment mode degrades to request until then), delivery only
 * when it is enabled, and free cancellation when configured.
 */
export const getStoreReassurance = ({
  settings,
  stripeAccountId,
  stripeChargesEnabled,
  paymentProcessor,
  demoVertical,
}: StoreReassuranceInput): StoreReassuranceKey[] => {
  const mode = getEffectiveReservationMode({
    settings,
    stripeAccountId,
    stripeChargesEnabled,
    paymentProcessor,
    demoVertical,
  });
  const items: StoreReassuranceKey[] =
    mode === "payment" ? ["instantConfirmation", "securePayment"] : ["requestConfirmation"];

  items.push(settings?.delivery?.enabled ? "localPickupOrDelivery" : "localPickup");

  if (hasFreeCancellation(settings?.cancellationPolicy)) {
    items.push("freeCancellation");
  }

  return items;
};
