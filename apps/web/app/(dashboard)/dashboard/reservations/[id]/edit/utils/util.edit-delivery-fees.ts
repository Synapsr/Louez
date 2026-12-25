import type { DeliverySettings } from "@louez/types";
import { automaticDeliveryFee, calculateTotalDeliveryFee, resolveDeliveryFee } from "@louez/utils";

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
  /** Null: only the fee of both legs together is known, stored or set by hand. */
  outboundFee: number | null;
  returnFee: number | null;
  totalFee: number;
  /** The store set the total by hand. */
  isManual: boolean;
  /** What the store's rates ask for the legs as edited, whatever the fee is. */
  automaticFee: number;
  isIncluded: boolean;
}

/**
 * The delivery fees the edit shows, as the server writes them. An amount set
 * by hand first, one amount for both legs. Else the stored fee while nothing
 * that prices the reservation is changed (or while the store shows no delivery
 * to choose, so the edit sends no legs), and today's rates once something is,
 * or once the store gave up the amount it had set. The settings may have changed
 * since the booking, so the stored fee is never split between two legs by
 * today's rates.
 */
export const resolveEditDeliveryFees = ({
  settings,
  legs,
  stored,
  manualFee,
  subtotal,
  isRepriced,
}: {
  settings: DeliverySettings | undefined;
  legs: EditedLegs;
  stored: { fee: number; isManual: boolean };
  /** The amount set by hand as the edit has it; null leaves the fee to the store's rates. */
  manualFee: number | null;
  subtotal: number;
  isRepriced: boolean;
}): EditDeliveryFees => {
  const isOutboundDelivered = legs.outbound.method === "address";
  const isReturnDelivered = legs.inbound.method === "address";
  const distances = {
    outboundKm: isOutboundDelivered ? legs.outbound.distance : null,
    returnKm: isReturnDelivered ? legs.inbound.distance : null,
  };
  const automaticFee = automaticDeliveryFee(distances, settings, subtotal);
  const { fee, isManual } = resolveDeliveryFee({
    hasAddressLeg: isOutboundDelivered || isReturnDelivered,
    manualFee,
    automaticFee: () => automaticFee,
  });
  if (isManual) {
    return {
      outboundFee: null,
      returnFee: null,
      totalFee: fee,
      isManual,
      automaticFee,
      isIncluded: false,
    };
  }

  const isIncluded = settings?.mode === "included";
  if (stored.isManual || (settings && isRepriced)) {
    const legFees =
      !settings || automaticFee === 0
        ? { outboundFee: 0, returnFee: 0 }
        : calculateTotalDeliveryFee(distances.outboundKm, distances.returnKm, settings, subtotal);
    return {
      outboundFee: legFees.outboundFee,
      returnFee: legFees.returnFee,
      totalFee: automaticFee,
      isManual,
      automaticFee,
      isIncluded,
    };
  }

  const sharesFee = isOutboundDelivered && isReturnDelivered && stored.fee > 0;
  return {
    outboundFee: sharesFee ? null : isOutboundDelivered ? stored.fee : 0,
    returnFee: sharesFee ? null : isReturnDelivered ? stored.fee : 0,
    totalFee: stored.fee,
    isManual,
    automaticFee,
    isIncluded: isIncluded && stored.fee === 0,
  };
};
