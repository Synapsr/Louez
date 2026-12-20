import type { ReservationLegFields } from "@louez/utils";
import {
  toReservationTotalsAmounts,
  type StoredReservationTotals,
} from "@/lib/reservations/util.reservation-totals-rows";

/**
 * What a reservation e-mail states besides its dates and lines: the amounts
 * its totals add up from, and where each leg happens (the store, one of its
 * locations, or the customer's address).
 */
export interface ReservationEmailDetails extends ReservationLegFields {
  /** The lines and the insurance, before the discount and the delivery fee. */
  subtotalAmount: number;
  /** The rental's total, tax included; never the deposit. */
  totalAmount: number;
  depositAmount: number;
  discountAmount?: number | null;
  deliveryFee?: number | null;
  taxRate?: number | null;
  subtotalExclTax?: number | null;
  taxAmount?: number | null;
  taxDisplayMode?: "inclusive" | "exclusive" | null;
  /**
   * False when the reservation came without any of its fulfillment fields (a
   * message queued before it carried them): it may have been a delivery, so
   * the e-mail names no place rather than the store's.
   */
  placesRecorded?: boolean;
}

/** A reservation row as stored: its `decimal` columns read as strings. */
export type StoredReservationEmailDetails = StoredReservationTotals &
  ReservationLegFields & { depositAmount: string };

const FULFILLMENT_KEYS = [
  "outboundMethod",
  "returnMethod",
  "deliveryOption",
  "deliveryAddress",
  "deliveryCity",
  "deliveryPostalCode",
  "returnAddress",
  "returnCity",
  "returnPostalCode",
  "pickupLocationSnapshot",
  "returnLocationSnapshot",
] as const satisfies ReadonlyArray<keyof ReservationLegFields>;

/**
 * The fulfillment columns alone, so a caller that hands over a whole row
 * passes nothing else to the e-mail.
 */
const fulfillmentOf = (row: ReservationLegFields): ReservationLegFields => ({
  outboundMethod: row.outboundMethod ?? null,
  returnMethod: row.returnMethod ?? null,
  deliveryOption: row.deliveryOption ?? null,
  deliveryAddress: row.deliveryAddress ?? null,
  deliveryCity: row.deliveryCity ?? null,
  deliveryPostalCode: row.deliveryPostalCode ?? null,
  returnAddress: row.returnAddress ?? null,
  returnCity: row.returnCity ?? null,
  returnPostalCode: row.returnPostalCode ?? null,
  pickupLocationSnapshot: row.pickupLocationSnapshot ?? null,
  returnLocationSnapshot: row.returnLocationSnapshot ?? null,
});

/**
 * Where a reservation's legs happen, and nothing else, for an e-mail that
 * names a place without the amounts (a reminder). A row that carries none of
 * the fields records nothing, unless it says so itself.
 */
export const toReservationEmailPlacesSource = (
  row: ReservationLegFields & { placesRecorded?: boolean },
): ReservationLegFields & { placesRecorded: boolean } => ({
  ...fulfillmentOf(row),
  placesRecorded: row.placesRecorded ?? FULFILLMENT_KEYS.some((key) => key in row),
});

export const toReservationEmailDetails = (
  row: StoredReservationEmailDetails,
): ReservationEmailDetails => {
  const amounts = toReservationTotalsAmounts(row);
  return {
    subtotalAmount: amounts.subtotalAmount,
    totalAmount: amounts.totalAmount,
    depositAmount: amounts.depositAmount ?? 0,
    discountAmount: amounts.discountAmount ?? null,
    deliveryFee: amounts.deliveryFee ?? null,
    taxRate: amounts.taxRate ?? null,
    subtotalExclTax: amounts.subtotalExclTax ?? null,
    taxAmount: amounts.taxAmount ?? null,
    taxDisplayMode: amounts.taxDisplayMode ?? null,
    ...fulfillmentOf(row),
    // A field present, even empty, records the legs; none present records nothing.
    placesRecorded: FULFILLMENT_KEYS.some((key) => key in row),
  };
};

/** The props every reservation e-mail template takes for its amounts and places. */
export const toReservationEmailProps = (details: ReservationEmailDetails) => ({
  subtotal: details.subtotalAmount,
  discountAmount: details.discountAmount ?? null,
  deliveryFee: details.deliveryFee ?? null,
  total: details.totalAmount,
  deposit: details.depositAmount,
  taxRate: details.taxRate ?? null,
  subtotalExclTax: details.subtotalExclTax ?? null,
  taxAmount: details.taxAmount ?? null,
  taxDisplayMode: details.taxDisplayMode ?? null,
  ...fulfillmentOf(details),
  placesRecorded: details.placesRecorded ?? true,
});
