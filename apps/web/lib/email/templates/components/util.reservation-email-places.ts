import type { ReservationLegFields } from "@louez/utils";

import {
  resolveReservationFulfillment,
  type FulfillmentPlace,
} from "@/lib/reservations/util.reservation-fulfillment";

/** What a place row of a reservation e-mail is, and so which label it takes. */
export type ReservationEmailPlaceKind =
  | "delivery"
  | "collection"
  | "deliveryAndCollection"
  | "pickup"
  | "return"
  | "pickupAndReturn";

export interface ReservationEmailPlace {
  kind: ReservationEmailPlaceKind;
  /** The store or location name; null at the customer's address. */
  name: string | null;
  /** Street, postal code and city on one line; null for a location recorded without one. */
  address: string | null;
}

/** Where each leg happens, as a reservation e-mail is given it. */
export interface ReservationEmailPlacesSource extends ReservationLegFields {
  /**
   * False when the message was queued before it recorded where each leg
   * happens: the booking may have been a delivery, so no place is named.
   */
  placesRecorded?: boolean;
}

/**
 * The row of one place. The customer's address shows only with an address;
 * a location the reservation recorded keeps its name without one; the store
 * itself, named only as a fallback, shows only with its address.
 */
const toRow = (
  place: FulfillmentPlace,
  kind: ReservationEmailPlaceKind,
  isLocation: boolean,
): ReservationEmailPlace[] => {
  if (place.kind === "address") {
    return place.address ? [{ kind, name: null, address: place.address }] : [];
  }
  return place.address || (isLocation && place.name)
    ? [{ kind, name: place.name, address: place.address }]
    : [];
};

/**
 * Where the customer receives the equipment and where it goes back, as a
 * reservation e-mail names them (the same answer as the customer's account,
 * `resolveReservationFulfillment`):
 *
 * - delivered to, or collected from, the customer: their address, with no
 *   store name above it; one row when both legs happen there;
 * - at one of the store's locations: its name and address, one row when the
 *   equipment goes back where it was collected;
 * - at the store itself, with no location recorded: the store's name and
 *   address as the pickup address.
 *
 * None when the message never recorded where the legs happen.
 */
export const getReservationEmailPlaces = (
  reservation: ReservationEmailPlacesSource,
  store: { name: string; address: string | null },
): ReservationEmailPlace[] => {
  if (reservation.placesRecorded === false) return [];
  const { pickup, dropoff, isSamePlace } = resolveReservationFulfillment({ reservation, store });
  const pickupLocation = Boolean(reservation.pickupLocationSnapshot);
  const returnLocation = Boolean(
    reservation.returnLocationSnapshot ?? reservation.pickupLocationSnapshot,
  );

  if (isSamePlace) {
    if (pickup.kind === "address") return toRow(pickup, "deliveryAndCollection", false);
    return pickupLocation || returnLocation
      ? toRow(pickup, "pickupAndReturn", true)
      : toRow(pickup, "pickup", false);
  }

  return [
    ...toRow(pickup, pickup.kind === "address" ? "delivery" : "pickup", pickupLocation),
    ...toRow(dropoff, dropoff.kind === "address" ? "collection" : "return", returnLocation),
  ];
};

type ReservationLeg = "pickup" | "return";

/** Each row's kind, as the reminder of one leg labels it; absent when the row is the other leg's. */
const LEG_KINDS: Record<
  ReservationLeg,
  Partial<Record<ReservationEmailPlaceKind, ReservationEmailPlaceKind>>
> = {
  pickup: {
    delivery: "delivery",
    pickup: "pickup",
    deliveryAndCollection: "delivery",
    pickupAndReturn: "pickup",
  },
  return: {
    collection: "collection",
    return: "return",
    deliveryAndCollection: "collection",
    pickupAndReturn: "return",
  },
};

/**
 * Where one leg happens, as its reminder names it: the customer's address for
 * a delivery or a collection, else the location (or the store) where the
 * equipment is picked up or brought back. A shared row keeps only that leg's
 * label: a pickup reminder says "pickup address", not "pickup and return".
 */
export const getReservationLegPlaces = (
  reservation: ReservationEmailPlacesSource,
  store: { name: string; address: string | null },
  leg: ReservationLeg,
): ReservationEmailPlace[] =>
  getReservationEmailPlaces(reservation, store).flatMap((place) => {
    const kind = LEG_KINDS[leg][place.kind];
    return kind ? [{ ...place, kind }] : [];
  });
