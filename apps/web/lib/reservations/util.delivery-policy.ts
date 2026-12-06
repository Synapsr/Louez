import type { LegMethod, ProductDeliveryMode } from "@louez/types";
import { resolveCartDeliveryPolicy, type DeliveryAvailability } from "@louez/utils";
import type { ReservationFailure } from "@louez/api/services/reservation-failure";

/** A product of the booking: its delivery mode decides the legs, its name says which one. */
export interface DeliveryCartProduct {
  id: string;
  name: string;
  deliveryMode?: ProductDeliveryMode | null;
}

/** What a booking may do once its products are allowed together. */
export type BookableDeliveryPolicy = "optional" | "pickup_only" | "delivery_only";

/** The legs of a booking, by method only: a missing leg is at the store. */
export type DeliveryLegMethods =
  | { outbound?: { method: LegMethod }; return?: { method: LegMethod } }
  | undefined;

/** A leg method as a reservation row stores it: an address, or the store. */
export const toLegMethod = (value: string): LegMethod =>
  value === "address" ? "address" : "store";

const namesOf = (products: readonly DeliveryCartProduct[]): string =>
  products.map((product) => product.name).join(", ");

/** The products a refusal is due to, for a caller that answers line by line. */
const refusedProducts = (products: readonly DeliveryCartProduct[]) => ({
  code: "delivery_mode_refused" as const,
  productIds: products.map((product) => product.id),
});

/**
 * Whether the booking's products allow its legs, as checkout shows them:
 * products to pick up and products to deliver never share a booking, a
 * product the store cannot deliver is never picked up instead, and a leg goes
 * where the policy sends it: never to an address for a booking picked up only,
 * the store's delivery off or without coordinates included. Pure: the
 * dashboard's forms show the same refusal before a save.
 */
export const checkDeliveryPolicy = ({
  availability,
  products,
  delivery,
}: {
  availability: DeliveryAvailability;
  products: readonly DeliveryCartProduct[];
  delivery: DeliveryLegMethods;
}): { ok: true; policy: BookableDeliveryPolicy } | ReservationFailure => {
  const policy = resolveCartDeliveryPolicy(products, availability);
  const hasOutboundDelivery = delivery?.outbound?.method === "address";
  const hasReturnDelivery = delivery?.return?.method === "address";

  switch (policy.kind) {
    case "conflict":
      return {
        ok: false,
        error: "errors.deliveryModeConflict",
        params: {
          pickupOnly: namesOf(policy.pickupOnly),
          deliveryOnly: namesOf(policy.deliveryOnly),
        },
        details: {
          code: "delivery_mode_conflict",
          pickupOnlyProductIds: policy.pickupOnly.map((product) => product.id),
          deliveryOnlyProductIds: policy.deliveryOnly.map((product) => product.id),
        },
      };
    case "delivery_unavailable":
      // Without products (custom lines only), it is the store's own mode.
      return policy.deliveryOnly.length > 0
        ? {
            ok: false,
            error: "errors.deliveryUnavailableForProducts",
            params: { products: namesOf(policy.deliveryOnly) },
            details: refusedProducts(policy.deliveryOnly),
          }
        : { ok: false, error: "errors.deliveryRequired" };
    case "delivery_only":
      // Delivered and collected: neither leg at the store or a pickup point.
      if (hasOutboundDelivery && hasReturnDelivery) break;
      return availability.deliveryOnly
        ? {
            ok: false,
            error: "errors.deliveryRequired",
            details: refusedProducts(policy.deliveryOnly),
          }
        : {
            ok: false,
            error: "errors.deliveryRequiredForProducts",
            params: { products: namesOf(policy.deliveryOnly) },
            details: refusedProducts(policy.deliveryOnly),
          };
    case "pickup_only":
      if (!hasOutboundDelivery && !hasReturnDelivery) break;
      // Products picked up only, in a store that delivers; else the store's own reason.
      if (availability.addressDelivery) {
        return {
          ok: false,
          error: "errors.deliveryRefusedForProducts",
          params: { products: namesOf(policy.pickupOnly) },
          details: refusedProducts(policy.pickupOnly),
        };
      }
      return {
        ok: false,
        error: availability.enabled
          ? "errors.storeCoordinatesNotConfigured"
          : "errors.deliveryNotEnabled",
      };
    case "optional":
      break;
  }
  return { ok: true, policy: policy.kind };
};

/**
 * The key a refusal keeps where an answer carries no params (the dashboard's
 * actions): its own when it names nothing, a general one when it names
 * products, which the dashboard's forms showed before the save.
 */
export const deliveryRefusalKey = (failure: ReservationFailure): string =>
  failure.params ? "errors.deliveryNotAllowedForProducts" : failure.error;
