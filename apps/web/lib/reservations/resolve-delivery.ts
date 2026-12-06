import { getRouteDistance } from "@louez/api/services";
import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";
import {
  getDeliveryAvailability,
  resolveCartDeliveryPolicy,
  type DeliveryAvailability,
} from "@louez/utils";
import type { CreateReservationDeliveryLegInput } from "@louez/validations";

import { resolveReservationLocationSnapshot } from "@louez/api/services/location-snapshots";
import { straightLineDistanceKm } from "@/lib/demo/demo-addresses";
import {
  calculateTotalDeliveryFee,
  isDeliveryOrderAmountEligible,
  validateDelivery,
} from "@/lib/utils/geo";

import {
  failReservation,
  type ReservationErrorParams,
  type ReservationFailure,
} from "@louez/api/services/reservation-failure";

type LocationSnapshot = Awaited<ReturnType<typeof resolveReservationLocationSnapshot>>;

interface DeliveryStore {
  id: string;
  name: string;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  settings: { country?: string } | null;
  /** A demo store (lib/demo) is never routed: no paid call, a straight line. */
  demoVertical?: string | null;
}

type RouteDistanceParams = Parameters<typeof getRouteDistance>[0];

const straightLineDistance = async (params: RouteDistanceParams) => ({
  distanceKm: straightLineDistanceKm(params),
  source: "haversine" as const,
});

/** A product of the booking as the server read it: its mode decides the legs. */
export interface DeliveryCartProduct {
  id: string;
  name: string;
  deliveryMode: ProductDeliveryMode;
}

/** What a booking may do once its products are allowed together. */
export type BookableDeliveryPolicy = "optional" | "pickup_only" | "delivery_only";

type DeliveryLegs =
  | { outbound: CreateReservationDeliveryLegInput; return: CreateReservationDeliveryLegInput }
  | undefined;

export interface ResolvedDelivery {
  /** Only an optional delivery has a minimum order: one the booking must take has none. */
  policy: BookableDeliveryPolicy;
  settings: DeliverySettings | undefined;
  outboundLeg: CreateReservationDeliveryLegInput | undefined;
  returnLeg: CreateReservationDeliveryLegInput | undefined;
  hasOutboundDelivery: boolean;
  hasReturnDelivery: boolean;
  hasAnyDelivery: boolean;
  fee: number;
  outboundDistanceKm: number | null;
  returnDistanceKm: number | null;
  pickupLocation: LocationSnapshot | null;
  returnLocation: LocationSnapshot | null;
}

const getErrorKey = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message.startsWith("errors.") ? error.message : fallback;

const isCoordinateInRange = (latitude: number, longitude: number): boolean =>
  latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;

type AddressLegCoordinates =
  | { ok: true; latitude: number; longitude: number }
  | { ok: false; reason: "missing" | "out_of_range" };

/** Coordinates of an address leg; null when the leg is a store pickup/return. */
const getAddressLegCoordinates = (
  leg: CreateReservationDeliveryLegInput | undefined,
): AddressLegCoordinates | null => {
  if (leg?.method !== "address") return null;
  if (!leg.latitude || !leg.longitude) return { ok: false, reason: "missing" };
  if (!isCoordinateInRange(leg.latitude, leg.longitude)) {
    return { ok: false, reason: "out_of_range" };
  }
  return { ok: true, latitude: leg.latitude, longitude: leg.longitude };
};

const toErrorParams = (
  params: Record<string, unknown> | undefined,
): ReservationErrorParams | undefined => {
  if (!params) return undefined;
  const entries = Object.entries(params).filter(
    (entry): entry is [string, string | number] =>
      typeof entry[1] === "string" || typeof entry[1] === "number",
  );
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const namesOf = (products: readonly DeliveryCartProduct[]): string =>
  products.map((product) => product.name).join(", ");

/**
 * Whether the booking's products allow its legs, as the checkout shows them:
 * products to pick up and products to deliver never share a booking, a
 * product the store cannot deliver is never picked up instead, and a leg goes
 * where the policy sends it. A store that does not deliver refuses an address
 * leg with the checks `resolveDelivery` runs on it.
 */
export const checkDeliveryPolicy = ({
  availability,
  products,
  delivery,
}: {
  availability: DeliveryAvailability;
  products: readonly DeliveryCartProduct[];
  delivery: DeliveryLegs;
}): { ok: true; policy: BookableDeliveryPolicy } | ReservationFailure => {
  const policy = resolveCartDeliveryPolicy(products, availability);
  const hasOutboundDelivery = delivery?.outbound.method === "address";
  const hasReturnDelivery = delivery?.return.method === "address";

  switch (policy.kind) {
    case "conflict":
      return failReservation(
        "errors.deliveryModeConflict",
        { pickupOnly: namesOf(policy.pickupOnly), deliveryOnly: namesOf(policy.deliveryOnly) },
        {
          code: "delivery_mode_conflict",
          pickupOnlyProductIds: policy.pickupOnly.map((product) => product.id),
          deliveryOnlyProductIds: policy.deliveryOnly.map((product) => product.id),
        },
      );
    case "delivery_unavailable":
      return failReservation("errors.deliveryUnavailableForProducts", {
        products: namesOf(policy.deliveryOnly),
      });
    case "delivery_only":
      // Delivered and collected: neither leg at the store or a pickup point.
      if (hasOutboundDelivery && hasReturnDelivery) break;
      return availability.deliveryOnly
        ? failReservation("errors.deliveryRequired")
        : failReservation("errors.deliveryRequiredForProducts", {
            products: namesOf(policy.deliveryOnly),
          });
    case "pickup_only":
      if ((hasOutboundDelivery || hasReturnDelivery) && availability.addressDelivery) {
        return failReservation("errors.deliveryRefusedForProducts", {
          products: namesOf(policy.pickupOnly),
        });
      }
      break;
    case "optional":
      break;
  }
  return { ok: true, policy: policy.kind };
};

/**
 * Pickup/return legs: the products' policy first, then store locations are
 * snapshotted, address legs are validated (coordinates, radius) and priced
 * from the routed distance. The fee is server-computed and free above the
 * store threshold.
 */
export const resolveDelivery = async ({
  store,
  settings,
  delivery,
  products,
  subtotal,
}: {
  store: DeliveryStore;
  settings: DeliverySettings | undefined;
  delivery: DeliveryLegs;
  /** Every product of the booking, its required accessories included, as read in the database. */
  products: readonly DeliveryCartProduct[];
  subtotal: number;
}): Promise<{ ok: true; delivery: ResolvedDelivery } | ReservationFailure> => {
  // The same reading as checkout and the store's launch checklist.
  const availability = getDeliveryAvailability(settings, store);
  const policyCheck = checkDeliveryPolicy({ availability, products, delivery });
  if (!policyCheck.ok) return policyCheck;
  const routeDistance = store.demoVertical ? straightLineDistance : getRouteDistance;
  const isDeliveryIncluded = availability.deliveryIncluded;
  const isMultiLocationEnabled = availability.multiLocation;

  const outboundLeg = delivery?.outbound;
  const returnLeg = delivery?.return;
  const hasOutboundDelivery = outboundLeg?.method === "address";
  const hasReturnDelivery = returnLeg?.method === "address";
  const hasAnyDelivery = hasOutboundDelivery || hasReturnDelivery;
  const hasOutboundStore = !outboundLeg || outboundLeg.method === "store";
  const hasReturnStore = !returnLeg || returnLeg.method === "store";

  // Both store legs are looked up at once; a failing outbound leg is reported
  // before a failing return leg, whichever settles first.
  const [pickupResult, returnResult] = await Promise.allSettled([
    hasOutboundStore
      ? resolveReservationLocationSnapshot({
          store,
          locationId: isMultiLocationEnabled ? (outboundLeg?.locationId ?? null) : null,
        })
      : Promise.resolve(null),
    hasReturnStore
      ? resolveReservationLocationSnapshot({
          store,
          locationId: isMultiLocationEnabled ? (returnLeg?.locationId ?? null) : null,
        })
      : Promise.resolve(null),
  ]);
  if (pickupResult.status === "rejected") {
    return failReservation(getErrorKey(pickupResult.reason, "errors.locationInvalid"));
  }
  if (returnResult.status === "rejected") {
    return failReservation(getErrorKey(returnResult.reason, "errors.locationInvalid"));
  }
  const pickupLocation = pickupResult.value;
  const returnLocation = returnResult.value;

  let fee = 0;
  let outboundDistanceKm: number | null = null;
  let returnDistanceKm: number | null = null;

  if (hasAnyDelivery) {
    if (!settings?.enabled) {
      return failReservation("errors.deliveryNotEnabled");
    }
    if (!store.latitude || !store.longitude) {
      return failReservation("errors.storeCoordinatesNotConfigured");
    }

    const storeLatitude = parseFloat(store.latitude);
    const storeLongitude = parseFloat(store.longitude);
    if (
      !Number.isFinite(storeLatitude) ||
      !Number.isFinite(storeLongitude) ||
      !isCoordinateInRange(storeLatitude, storeLongitude)
    ) {
      return failReservation("errors.storeCoordinatesInvalid");
    }

    const outboundAddress = getAddressLegCoordinates(outboundLeg);
    if (outboundAddress && !outboundAddress.ok) {
      return failReservation(
        outboundAddress.reason === "missing"
          ? "errors.deliveryAddressRequired"
          : "errors.deliveryAddressInvalid",
      );
    }
    const returnAddress = getAddressLegCoordinates(returnLeg);
    if (returnAddress && !returnAddress.ok) {
      return failReservation(
        returnAddress.reason === "missing"
          ? "errors.returnAddressRequired"
          : "errors.returnAddressInvalid",
      );
    }

    // Legs are routed one after the other: an outbound address beyond the
    // radius is reported before the return leg costs a routing call.
    if (outboundAddress) {
      const outbound = await routeDistance({
        originLatitude: storeLatitude,
        originLongitude: storeLongitude,
        destinationLatitude: outboundAddress.latitude,
        destinationLongitude: outboundAddress.longitude,
      });
      outboundDistanceKm = outbound.distanceKm;
      const validation = validateDelivery(outboundDistanceKm, settings);
      if (!validation.valid) {
        return failReservation(
          validation.errorKey || "errors.deliveryTooFar",
          toErrorParams(validation.errorParams),
        );
      }
    }

    if (returnAddress) {
      const inbound = await routeDistance({
        originLatitude: storeLatitude,
        originLongitude: storeLongitude,
        destinationLatitude: returnAddress.latitude,
        destinationLongitude: returnAddress.longitude,
      });
      returnDistanceKm = inbound.distanceKm;
      const validation = validateDelivery(returnDistanceKm, settings);
      if (!validation.valid) {
        return failReservation("errors.returnAddressTooFar", toErrorParams(validation.errorParams));
      }
    }

    if (!isDeliveryIncluded) {
      fee = calculateTotalDeliveryFee(
        outboundDistanceKm,
        returnDistanceKm,
        settings,
        subtotal,
      ).totalFee;
    }
  }

  return {
    ok: true,
    delivery: {
      policy: policyCheck.policy,
      settings,
      outboundLeg,
      returnLeg,
      hasOutboundDelivery,
      hasReturnDelivery,
      hasAnyDelivery,
      fee,
      outboundDistanceKm,
      returnDistanceKm,
      pickupLocation,
      returnLocation,
    },
  };
};

/**
 * Optional delivery may require a minimum order; checked on the subtotal net
 * of the promo discount, after the promo has been evaluated. A delivery the
 * booking must take (the store's mode or its products) has none.
 */
export const validateDeliveryMinimumOrder = (
  delivery: Pick<ResolvedDelivery, "policy" | "hasAnyDelivery" | "settings">,
  eligibleSubtotal: number,
): { ok: true } | ReservationFailure => {
  if (
    delivery.policy === "optional" &&
    delivery.hasAnyDelivery &&
    delivery.settings &&
    !isDeliveryOrderAmountEligible(eligibleSubtotal, delivery.settings)
  ) {
    return failReservation("errors.deliveryMinimumOrderAmountNotMet", {
      amount: (delivery.settings.minimumOrderAmountForDelivery ?? 0).toFixed(2),
    });
  }
  return { ok: true };
};
