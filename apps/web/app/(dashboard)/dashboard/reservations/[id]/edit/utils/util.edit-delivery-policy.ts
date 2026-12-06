import type { DeliverySettings, LegMethod } from "@louez/types";
import {
  getDeliveryAvailability,
  resolveCartDeliveryPolicy,
  type CartDeliveryPolicyKind,
} from "@louez/utils";
import type { ReservationFailure } from "@louez/api/services/reservation-failure";

import {
  checkDeliveryPolicy,
  type DeliveryCartProduct,
} from "@/lib/reservations/util.delivery-policy";

interface EditLegs {
  outbound: LegMethod;
  return: LegMethod;
}

interface EditDeliveryPolicyInput {
  /** The store's delivery settings, also when it shows no delivery section. */
  deliverySettings: DeliverySettings | undefined;
  store: { latitude: number | null; longitude: number | null };
  /** The products the form knows (the catalog and the lines' own), with their delivery modes. */
  products: readonly DeliveryCartProduct[];
  /** The products of the lines as edited, and as the reservation was loaded. */
  productIds: readonly string[];
  initialProductIds: readonly string[];
  legs: EditLegs;
  initialLegs: EditLegs;
}

const sameIds = (left: readonly string[], right: readonly string[]): boolean => {
  const a = new Set(left);
  const b = new Set(right);
  return a.size === b.size && [...a].every((id) => b.has(id));
};

/**
 * What the edited reservation's products allow, as the server checks it: the
 * refusal its legs get once the edit changes its legs or its products (a
 * reservation keeps the legs it was booked with until then), and the policy
 * of its lines, which says whether a minimum order applies.
 */
export const readEditDeliveryPolicy = ({
  deliverySettings,
  store,
  products,
  productIds,
  initialProductIds,
  legs,
  initialLegs,
}: EditDeliveryPolicyInput): {
  policy: CartDeliveryPolicyKind;
  refusal: ReservationFailure | null;
} => {
  const lineProducts = [...new Set(productIds)].flatMap((id) => {
    const product = products.find((candidate) => candidate.id === id);
    return product ? [product] : [];
  });
  const availability = getDeliveryAvailability(deliverySettings, store);
  const check = checkDeliveryPolicy({
    availability,
    products: lineProducts,
    delivery: { outbound: { method: legs.outbound }, return: { method: legs.return } },
  });
  const changed =
    legs.outbound !== initialLegs.outbound ||
    legs.return !== initialLegs.return ||
    !sameIds(productIds, initialProductIds);
  return {
    policy: resolveCartDeliveryPolicy(lineProducts, availability).kind,
    refusal: changed && !check.ok ? check : null,
  };
};
