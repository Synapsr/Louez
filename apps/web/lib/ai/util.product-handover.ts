import type { ProductDeliveryMode } from "@louez/types";
import { resolveProductDeliveryMode, type DeliveryAvailability } from "@louez/utils";

/** How a product is handed over, in the words the AI assistants read and say. */
export type ProductHandover = "pickup only" | "delivery required" | "pickup or delivery";

/**
 * A product's handover when it sets its own, or when the store's settings
 * hand it over otherwise than the store's own products
 * (`resolveProductDeliveryMode`): a product left to the customer's choice in
 * a store that delivers every booking is picked up or delivered, or picked
 * up only while that store cannot deliver. Null for a product handed over as
 * the store's own are.
 */
export const productHandoverOf = (
  deliveryMode: ProductDeliveryMode,
  availability: DeliveryAvailability,
): ProductHandover | null => {
  const own = resolveProductDeliveryMode(deliveryMode, availability).mode;
  const storeOwn = resolveProductDeliveryMode("inherit", availability).mode;
  if (deliveryMode === "pickup_only" || (own === "pickup_only" && storeOwn !== "pickup_only")) {
    return "pickup only";
  }
  if (deliveryMode === "delivery_only") return "delivery required";
  if (own === "optional" && storeOwn !== "optional") return "pickup or delivery";
  return null;
};
