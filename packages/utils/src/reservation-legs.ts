import type { ReservationLocationSnapshot } from "@louez/types";

import { formatLocationAddress } from "./format-location-address";

/** The reservation columns that say where each leg happens. */
export interface ReservationLegFields {
  outboundMethod?: string | null;
  returnMethod?: string | null;
  /** Legacy round-trip flag, still the only signal on rows older than the legs. */
  deliveryOption?: string | null;
  deliveryAddress?: string | null;
  deliveryCity?: string | null;
  deliveryPostalCode?: string | null;
  deliveryCountry?: string | null;
  returnAddress?: string | null;
  returnCity?: string | null;
  returnPostalCode?: string | null;
  returnCountry?: string | null;
  pickupLocationSnapshot?: ReservationLocationSnapshot | null;
  returnLocationSnapshot?: ReservationLocationSnapshot | null;
}

/** The customer's address a leg happens at, as the reservation stores it. */
export interface ReservationLegAddress {
  address: string | null;
  city: string | null;
  postalCode: string | null;
  country: string | null;
}

/**
 * Where one leg happens: at the store, at the location chosen at booking
 * (null: the store's own address), or at the customer's address.
 */
export type ReservationLeg =
  | { kind: "store"; location: ReservationLocationSnapshot | null }
  | { kind: "address"; address: ReservationLegAddress };

const deliveryOf = (reservation: ReservationLegFields): ReservationLegAddress => ({
  address: reservation.deliveryAddress ?? null,
  city: reservation.deliveryCity ?? null,
  postalCode: reservation.deliveryPostalCode ?? null,
  country: reservation.deliveryCountry ?? null,
});

const returnOf = (reservation: ReservationLegFields): ReservationLegAddress => ({
  address: reservation.returnAddress ?? null,
  city: reservation.returnCity ?? null,
  postalCode: reservation.returnPostalCode ?? null,
  country: reservation.returnCountry ?? null,
});

/** Whether a leg goes to an address: the reservation is delivered, collected, or both. */
export const isReservationDelivered = (reservation: ReservationLegFields): boolean => {
  const { pickup, dropoff } = resolveReservationLegs(reservation);
  return pickup.kind === "address" || dropoff.kind === "address";
};

/**
 * Where the customer collects the equipment (`pickup`) and where it comes
 * back (`dropoff`), from the reservation's own columns.
 *
 * Rows booked before the legs existed only carry `deliveryOption`: a
 * delivery there, with an address, is an outbound address leg. A collection
 * without its own address uses the delivery one; a return to the store
 * without its own location goes back to the pickup location.
 */
export const resolveReservationLegs = (
  reservation: ReservationLegFields,
): { pickup: ReservationLeg; dropoff: ReservationLeg } => {
  const delivery = deliveryOf(reservation);
  const collection = returnOf(reservation);
  const isDelivered =
    reservation.outboundMethod === "address" ||
    (reservation.deliveryOption === "delivery" && Boolean(formatLocationAddress(delivery)));
  const isCollected = reservation.returnMethod === "address";

  return {
    pickup: isDelivered
      ? { kind: "address", address: delivery }
      : { kind: "store", location: reservation.pickupLocationSnapshot ?? null },
    dropoff: isCollected
      ? { kind: "address", address: formatLocationAddress(collection) ? collection : delivery }
      : {
          kind: "store",
          location:
            reservation.returnLocationSnapshot ?? reservation.pickupLocationSnapshot ?? null,
        },
  };
};
