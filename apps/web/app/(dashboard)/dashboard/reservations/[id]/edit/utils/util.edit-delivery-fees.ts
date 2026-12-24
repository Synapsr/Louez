import type { DeliverySettings } from "@louez/types";

import { calculateTotalDeliveryFee } from "@/lib/utils/geo";

import type { EditedDeliveryLeg } from "../hooks/use-edit-reservation-delivery";
import type { ReservationDelivery } from "../types";

interface EditedLegs {
  outbound: EditedDeliveryLeg;
  inbound: EditedDeliveryLeg;
}

const parseCoordinate = (value: string | null): number | null =>
  value ? Number.parseFloat(value) : null;

const hasLegChanged = (
  leg: EditedDeliveryLeg,
  stored: {
    method: string;
    locationId: string | null;
    address: string | null;
    latitude: string | null;
    longitude: string | null;
  },
): boolean =>
  leg.method !== stored.method ||
  (leg.method === "store"
    ? leg.locationId !== stored.locationId
    : leg.address.address !== (stored.address ?? "") ||
      leg.address.latitude !== parseCoordinate(stored.latitude) ||
      leg.address.longitude !== parseCoordinate(stored.longitude));

/** Whether the legs as edited are not the ones the reservation stores. */
export const haveDeliveryLegsChanged = (
  { outbound, inbound }: EditedLegs,
  stored: ReservationDelivery,
): boolean =>
  hasLegChanged(outbound, {
    method: stored.outboundMethod,
    locationId: stored.pickupLocationId,
    address: stored.deliveryAddress,
    latitude: stored.deliveryLatitude,
    longitude: stored.deliveryLongitude,
  }) ||
  hasLegChanged(inbound, {
    method: stored.returnMethod,
    locationId: stored.returnLocationId,
    address: stored.returnAddress,
    latitude: stored.returnLatitude,
    longitude: stored.returnLongitude,
  });

export interface EditDeliveryFees {
  /** Null: the reservation stores one fee for both legs, never what each one cost. */
  outboundFee: number | null;
  returnFee: number | null;
  totalFee: number;
  isIncluded: boolean;
}

/**
 * The delivery fees the edit shows, as the server writes them: the stored fee
 * while nothing that prices the reservation is changed (or while the store
 * shows no delivery section, so the edit sends no legs), today's tariff once
 * something is. The settings may have changed since the booking, so the stored
 * fee is never split between two legs by today's tariff.
 */
export const resolveEditDeliveryFees = ({
  settings,
  legs,
  storedFee,
  subtotal,
  isRepriced,
}: {
  settings: DeliverySettings | undefined;
  legs: EditedLegs;
  storedFee: number;
  subtotal: number;
  isRepriced: boolean;
}): EditDeliveryFees => {
  const isIncluded = settings?.mode === "included";
  if (settings && isRepriced) {
    if (!settings.enabled || isIncluded) {
      return { outboundFee: 0, returnFee: 0, totalFee: 0, isIncluded };
    }
    const distanceOf = (leg: EditedDeliveryLeg) => (leg.method === "address" ? leg.distance : null);
    return {
      ...calculateTotalDeliveryFee(
        distanceOf(legs.outbound),
        distanceOf(legs.inbound),
        settings,
        subtotal,
      ),
      isIncluded,
    };
  }

  const isOutboundDelivered = legs.outbound.method === "address";
  const isReturnDelivered = legs.inbound.method === "address";
  const sharesFee = isOutboundDelivered && isReturnDelivered && storedFee > 0;
  return {
    outboundFee: sharesFee ? null : isOutboundDelivered ? storedFee : 0,
    returnFee: sharesFee ? null : isReturnDelivered ? storedFee : 0,
    totalFee: storedFee,
    isIncluded: isIncluded && storedFee === 0,
  };
};
