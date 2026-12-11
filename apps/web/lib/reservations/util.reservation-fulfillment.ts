import type { ReservationLocationSnapshot } from "@louez/types";

import {
  formatLocationAddress,
  resolveReservationLegs,
  type ReservationLeg,
  type ReservationLegFields,
} from "@louez/utils";

/** The two moments a customer has to be somewhere: collecting, then giving back. */
export type FulfillmentLeg = "pickup" | "dropoff";

/** A leg happens either at one of the store's locations, or at the customer's address. */
export interface FulfillmentPlace {
  kind: "store" | "address";
  /** Store location name; null when the leg happens at the customer's address. */
  name: string | null;
  /** Street, postal code and city on one line. */
  address: string | null;
}

export interface ReservationFulfillment {
  pickup: FulfillmentPlace;
  dropoff: FulfillmentPlace;
  /** True when the equipment goes back exactly where it was collected. */
  isSamePlace: boolean;
}

interface FulfillmentStore {
  name: string;
  address: string | null;
}

const toStorePlace = (
  snapshot: ReservationLocationSnapshot | null,
  store: FulfillmentStore,
): FulfillmentPlace =>
  snapshot
    ? { kind: "store", name: snapshot.name, address: formatLocationAddress(snapshot) }
    : { kind: "store", name: store.name, address: store.address };

const toPlace = (leg: ReservationLeg, store: FulfillmentStore): FulfillmentPlace =>
  leg.kind === "store"
    ? toStorePlace(leg.location, store)
    : { kind: "address", name: null, address: formatLocationAddress(leg.address) };

const isSamePlace = (pickup: FulfillmentPlace, dropoff: FulfillmentPlace): boolean =>
  pickup.kind === dropoff.kind &&
  pickup.name === dropoff.name &&
  pickup.address === dropoff.address;

/**
 * Where the customer collects the equipment and where they bring it back — the
 * one answer the reservation page and its calendar event both need, from the
 * legs `resolveReservationLegs` (`@louez/utils`) reads.
 *
 * Store legs read their snapshot, so a location renamed or moved since booking
 * still shows the address the customer was given; a leg at the store's own
 * address shows the store.
 */
export const resolveReservationFulfillment = ({
  reservation,
  store,
}: {
  reservation: ReservationLegFields;
  store: FulfillmentStore;
}): ReservationFulfillment => {
  const legs = resolveReservationLegs(reservation);
  const pickup = toPlace(legs.pickup, store);
  const dropoff = toPlace(legs.dropoff, store);
  return { pickup, dropoff, isSamePlace: isSamePlace(pickup, dropoff) };
};

/**
 * Which `storefront.account.fulfillment` key names the place, or null when the
 * store location carries its own name.
 */
export const getFulfillmentPlaceKey = (
  place: FulfillmentPlace,
  leg: FulfillmentLeg,
): "deliveredToYou" | "collectedFromYou" | "storeFallback" | null => {
  if (place.kind === "address") return leg === "pickup" ? "deliveredToYou" : "collectedFromYou";
  return place.name ? null : "storeFallback";
};

/** One-line place for a calendar field: what it is called, then where it is. */
export const formatFulfillmentPlaceLine = (place: FulfillmentPlace, name: string): string =>
  [name, place.address].filter(Boolean).join(" — ");
