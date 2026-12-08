import {
  resolveReservationFulfillment,
  type FulfillmentPlace,
  type ReservationFulfillmentFields,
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
  /** Street, postal code and city on one line. */
  address: string;
}

const toRow = (place: FulfillmentPlace, kind: ReservationEmailPlaceKind): ReservationEmailPlace[] =>
  place.address
    ? [{ kind, name: place.kind === "address" ? null : place.name, address: place.address }]
    : [];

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
 * A place with no address is left out.
 */
export const getReservationEmailPlaces = (
  reservation: ReservationFulfillmentFields,
  store: { name: string; address: string | null },
): ReservationEmailPlace[] => {
  const { pickup, dropoff, isSamePlace } = resolveReservationFulfillment({ reservation, store });

  if (isSamePlace) {
    if (pickup.kind === "address") return toRow(pickup, "deliveryAndCollection");
    const hasLocation = Boolean(
      reservation.pickupLocationSnapshot ?? reservation.returnLocationSnapshot,
    );
    return toRow(pickup, hasLocation ? "pickupAndReturn" : "pickup");
  }

  return [
    ...toRow(pickup, pickup.kind === "address" ? "delivery" : "pickup"),
    ...toRow(dropoff, dropoff.kind === "address" ? "collection" : "return"),
  ];
};
