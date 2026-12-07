import type { ProductDeliveryMode } from "@louez/types";
import {
  getProductOwnDeliveryMode,
  resolveProductDeliveryMode,
  type DeliveryAvailability,
} from "@louez/utils";

/** How a product is handed over, in the words the AI assistants read and say. */
export type ProductHandover =
  | "pickup only"
  | "delivery required"
  | "pickup or delivery"
  | "delivery unavailable";

/**
 * A product's handover when it sets its own, in a store that lets it
 * (`getProductOwnDeliveryMode`), or when the store's settings hand it over
 * otherwise than the store's own products (`resolveProductDeliveryMode`): a
 * product left to the customer's choice in a store that delivers every
 * booking is picked up or delivered, or picked up only while that store
 * cannot deliver. A product that must be delivered while the store cannot
 * deliver is said unavailable, whoever decides it: it cannot be booked
 * anywhere until then. Null for a product handed over as the store's own are.
 */
export const productHandoverOf = (
  deliveryMode: ProductDeliveryMode,
  availability: DeliveryAvailability,
): ProductHandover | null => {
  const { mode: own, deliveryUnavailable } = resolveProductDeliveryMode(deliveryMode, availability);
  if (deliveryUnavailable) return "delivery unavailable";
  const set = getProductOwnDeliveryMode(deliveryMode, availability);
  const storeOwn = resolveProductDeliveryMode("inherit", availability).mode;
  if (set === "pickup_only" || (own === "pickup_only" && storeOwn !== "pickup_only")) {
    return "pickup only";
  }
  if (set === "delivery_only") return "delivery required";
  if (own === "optional" && storeOwn !== "optional") return "pickup or delivery";
  return null;
};

/**
 * A product's delivery mode as the dashboard assistant reads it: the mode it
 * keeps (`deliveryMode`), whether the store applies it (`deliveryModeApplies`:
 * delivery on and products allowed their own mode), and how it is handed over
 * now (`handover`). A kept mode the store does not apply changes nothing.
 */
export const productDeliveryFacts = (
  deliveryMode: ProductDeliveryMode,
  availability: DeliveryAvailability,
) => ({
  deliveryMode,
  deliveryModeApplies: availability.perProductMode,
  handover: productHandoverOf(deliveryMode, availability),
});
