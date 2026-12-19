import type { AgendaEntry } from "@/lib/dashboard/util.day-agenda";

import type { HomeReservation } from "./home-types";

/**
 * Where an agenda row happens, for a store with several places: one of the
 * store's places, or the customer's town for a delivered leg.
 */
export type AgendaPlace =
  | {
      kind: "store";
      /** The place the gear leaves from (a pickup) or comes back to (a return). */
      name: string;
      /** On a return booked at another place than its pickup: where it left from. */
      from: string | null;
    }
  | { kind: "address"; city: string };

/**
 * The row's place, read the way the legs are read elsewhere
 * (`resolveReservationFulfillment`, the reservation page, the calendar sync):
 * a return without its own place comes back where it left, a collection
 * without its own address is made where the gear was delivered, and a leg
 * without any place is the store's own (`storeName`). Null for a delivered
 * leg whose town is not known.
 */
export const getAgendaPlace = (
  { kind, reservation }: Pick<AgendaEntry<HomeReservation>, "kind" | "reservation">,
  storeName: string,
): AgendaPlace | null => {
  const pickupName =
    reservation.outboundMethod === "address"
      ? null
      : (reservation.pickupLocationSnapshot?.name ?? null);

  if (kind === "departure") {
    if (reservation.outboundMethod === "address") {
      return reservation.deliveryCity ? { kind: "address", city: reservation.deliveryCity } : null;
    }
    // A pickup without its own place is the store's, never the return's.
    return { kind: "store", name: pickupName ?? storeName, from: null };
  }

  if (reservation.returnMethod === "address") {
    const city = reservation.returnCity ?? reservation.deliveryCity;
    return city ? { kind: "address", city } : null;
  }
  const name = reservation.returnLocationSnapshot?.name ?? pickupName ?? storeName;
  return { kind: "store", name, from: pickupName && pickupName !== name ? pickupName : null };
};
