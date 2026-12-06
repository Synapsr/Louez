import { getRouteDistance } from "@louez/api/services";
import type { DeliverySettings, StoreSettings } from "@louez/types";
import { getDeliveryAvailability } from "@louez/utils";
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

import {
  checkDeliveryPolicy,
  type BookableDeliveryPolicy,
  type DeliveryCartProduct,
  type DeliveryLegMethods,
} from "./util.delivery-policy";

type LocationSnapshot = Awaited<ReturnType<typeof resolveReservationLocationSnapshot>>;

/** The store's delivery as its row holds it: its settings and coordinates. */
interface DeliveryStoreRow {
  settings: StoreSettings | null;
  latitude: string | null;
  longitude: string | null;
}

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
  /** The store's coordinates the address legs were measured from; null without one. */
  origin: { latitude: number; longitude: number } | null;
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

/** A measured address leg beyond the store's radius, refused as checkout says it; null within it. */
const refuseLegDistance = (
  leg: "outbound" | "return",
  distanceKm: number,
  settings: DeliverySettings,
): ReservationFailure | null => {
  const validation = validateDelivery(distanceKm, settings);
  if (validation.valid) return null;
  return leg === "outbound"
    ? failReservation(
        validation.errorKey || "errors.deliveryTooFar",
        toErrorParams(validation.errorParams),
      )
    : failReservation("errors.returnAddressTooFar", toErrorParams(validation.errorParams));
};

/** The fee of the measured legs: none when the store includes delivery, else its tariff's. */
const feeOfLegs = ({
  outboundDistanceKm,
  returnDistanceKm,
  settings,
  isIncluded,
  subtotal,
}: {
  outboundDistanceKm: number | null;
  returnDistanceKm: number | null;
  settings: DeliverySettings;
  isIncluded: boolean;
  subtotal: number;
}): number =>
  isIncluded
    ? 0
    : calculateTotalDeliveryFee(outboundDistanceKm, returnDistanceKm, settings, subtotal).totalFee;

const toCents = (amount: number): number => Math.round(amount * 100);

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
  let origin: ResolvedDelivery["origin"] = null;
  let outboundDistanceKm: number | null = null;
  let returnDistanceKm: number | null = null;

  // The policy lets an address leg through only while the store delivers:
  // delivery on, and its coordinates set and on the map.
  if (hasAnyDelivery && settings) {
    const storeLatitude = Number(store.latitude);
    const storeLongitude = Number(store.longitude);
    origin = { latitude: storeLatitude, longitude: storeLongitude };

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
      const tooFar = refuseLegDistance("outbound", outboundDistanceKm, settings);
      if (tooFar) return tooFar;
    }

    if (returnAddress) {
      const inbound = await routeDistance({
        originLatitude: storeLatitude,
        originLongitude: storeLongitude,
        destinationLatitude: returnAddress.latitude,
        destinationLongitude: returnAddress.longitude,
      });
      returnDistanceKm = inbound.distanceKm;
      const tooFar = refuseLegDistance("return", returnDistanceKm, settings);
      if (tooFar) return tooFar;
    }

    fee = feeOfLegs({
      outboundDistanceKm,
      returnDistanceKm,
      settings,
      isIncluded: isDeliveryIncluded,
      subtotal,
    });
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
      origin,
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
    delivery.hasAnyDelivery &&
    delivery.settings &&
    !isDeliveryOrderAmountEligible(eligibleSubtotal, delivery.settings, delivery.policy)
  ) {
    return failReservation("errors.deliveryMinimumOrderAmountNotMet", {
      amount: (delivery.settings.minimumOrderAmountForDelivery ?? 0).toFixed(2),
    });
  }
  return { ok: true };
};

/**
 * A resolved delivery checked again against the store's row as its lock
 * reads it, with nothing measured again: the products' policy and the minimum
 * order, then, for address legs, the routes measured before the lock, from
 * the same coordinates, within the store's radius now, at the fee its tariff
 * gives now. A store moved or a tariff changed since asks to confirm again.
 */
export const confirmDelivery = ({
  store,
  products,
  delivery,
  resolved,
  subtotal,
  eligibleSubtotal,
}: {
  store: DeliveryStoreRow;
  products: readonly DeliveryCartProduct[];
  delivery: DeliveryLegMethods;
  resolved: Pick<
    ResolvedDelivery,
    "hasAnyDelivery" | "fee" | "origin" | "outboundDistanceKm" | "returnDistanceKm"
  >;
  /** The rental subtotal the fee was computed from (free delivery above a threshold). */
  subtotal: number;
  /** The subtotal net of the promo discount, which the minimum order reads. */
  eligibleSubtotal: number;
}): { ok: true } | ReservationFailure => {
  const settings = store.settings?.delivery;
  const availability = getDeliveryAvailability(settings, store);
  const policy = checkDeliveryPolicy({ availability, products, delivery });
  if (!policy.ok) return policy;
  const minimumOrder = validateDeliveryMinimumOrder(
    { policy: policy.policy, hasAnyDelivery: resolved.hasAnyDelivery, settings },
    eligibleSubtotal,
  );
  if (!minimumOrder.ok || !resolved.hasAnyDelivery || !settings) return minimumOrder;

  if (
    resolved.origin === null ||
    Number(store.latitude) !== resolved.origin.latitude ||
    Number(store.longitude) !== resolved.origin.longitude
  ) {
    return failReservation("errors.deliveryTermsChanged");
  }
  const outboundTooFar =
    resolved.outboundDistanceKm === null
      ? null
      : refuseLegDistance("outbound", resolved.outboundDistanceKm, settings);
  if (outboundTooFar) return outboundTooFar;
  const returnTooFar =
    resolved.returnDistanceKm === null
      ? null
      : refuseLegDistance("return", resolved.returnDistanceKm, settings);
  if (returnTooFar) return returnTooFar;

  const fee = feeOfLegs({
    outboundDistanceKm: resolved.outboundDistanceKm,
    returnDistanceKm: resolved.returnDistanceKm,
    settings,
    isIncluded: availability.deliveryIncluded,
    subtotal,
  });
  return toCents(fee) === toCents(resolved.fee)
    ? { ok: true }
    : failReservation("errors.deliveryTermsChanged");
};
