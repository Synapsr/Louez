import type { CartDeliveryPolicyKind } from "@louez/utils";

import type { CartResolutionStatus } from "@/contexts/cart-context";

import type { CartBlockedReasonKey } from "./cart-drawer-view";

/**
 * Why the cart cannot go to checkout, as the drawer says it: lines refused
 * first, then the catalog that could not be read or is still being read,
 * and only then what the products' delivery modes refuse. A policy still
 * unknown (null) refuses nothing.
 */
export const getCartBlockedReasonKey = (
  status: CartResolutionStatus,
  hasUnavailableLines: boolean,
  deliveryPolicy: CartDeliveryPolicyKind | null,
): CartBlockedReasonKey | null => {
  if (hasUnavailableLines) return "checkoutBlocked";
  if (status === "error") return "resolveError";
  if (status === "loading") return "checking";
  if (deliveryPolicy === "conflict") return "deliveryConflict";
  if (deliveryPolicy === "delivery_unavailable") return "deliveryUnavailable";
  return null;
};
