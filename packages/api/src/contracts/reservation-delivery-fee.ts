import { z } from "zod";

import { apiError } from "../platform/errors";
import { reservationOutput, type ReservationStatus } from "./reservations";

/**
 * The delivery fee of a reservation, set by hand or left to the store's rates
 * (`reservations.updateDeliveryFee`, docs/domain/reservation-changes.md): one
 * fee for both legs, which a reservation shows as `deliveryFee` and
 * `deliveryFeeManual`.
 */

/** The largest amount the column holds with the reservation's other amounts. */
export const DELIVERY_FEE_MAX = 1_000_000;

const deliveryFeeAmount = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "A decimal string with two decimals at most, such as 15.00")
  .refine((value) => Number(value) <= DELIVERY_FEE_MAX, `At most ${DELIVERY_FEE_MAX}`);

/** Strict: a field this version does not take is refused, never ignored. */
export const updateReservationDeliveryFeeInput = z.strictObject({
  id: z.string().min(1).max(64),
  amount: deliveryFeeAmount
    .nullable()
    .describe(
      "The delivery fee for both legs, set by hand, as a decimal string in the reservation's currency, on the same basis (tax included or not) as its other prices: \"0.00\" offers the delivery. null goes back to the automatic calculation: the store's current rates over the distances the reservation keeps.",
    ),
  notifyCustomer: z
    .boolean()
    .default(false)
    .describe(
      "true: the customer gets the “booking modified” e-mail, at the address the preview names. Refused with RESERVATION_CUSTOMER_UNREACHABLE when the customer has no e-mail address or this instance sends no e-mail. false (default): no message.",
    ),
});

/** The change's own facts, next to the reservation as `reservations.get` returns it. */
export const deliveryFeeChangeSchema = z.object({
  /** False when the fee already was as asked: nothing was written, nothing sent. */
  changed: z.boolean(),
  /** The fee before the change, in the reservation's currency (`currency`). */
  previousDeliveryFee: z.string(),
  previousDeliveryFeeManual: z.boolean(),
  /** The total before the change. */
  previousTotal: z.string(),
  /** New total less the previous one: owed when positive. */
  difference: z.string(),
  /** What remains to pay for the rental, the deposit left out; "0.00" once it is settled. */
  balanceDue: z.string(),
  /** What was paid beyond the total, for the store to give back; "0.00" when nothing was. */
  overpaid: z.string(),
  /**
   * The customer's “booking modified” e-mail, queued with the change; `to` is
   * null for a caller who may not read customers. Null when none was asked
   * for, or nothing changed.
   */
  customerMessage: z.object({ channel: z.literal("email"), to: z.string().nullable() }).nullable(),
});
export type DeliveryFeeChange = z.infer<typeof deliveryFeeChangeSchema>;

export const updateReservationDeliveryFeeOutput = reservationOutput.extend(
  deliveryFeeChangeSchema.shape,
);

/** What a “modified” activity row keeps of the delivery fee, when the change moved it. */
export const deliveryFeeHistorySchema = z.object({
  previous: z.number(),
  updated: z.number(),
  /** The store left a fee set by hand for the automatic calculation. */
  backToAutomatic: z.boolean(),
});
export type DeliveryFeeHistory = z.infer<typeof deliveryFeeHistorySchema>;

export const deliveryFeeErrors = {
  /** Neither leg goes to an address: there is no delivery to price. */
  notDelivered: (id: string) =>
    apiError("CONFLICT", "RESERVATION_NOT_DELIVERED", {
      message:
        "Not changed: neither leg of this reservation goes to an address, so it has no delivery fee to set. Nothing was written.",
      i18nKey: "errors.deliveryFeeNotDelivered",
      details: { id },
    }),
  /** Over, cancelled or refused: its amounts stay as they were. */
  closed: (id: string, status: ReservationStatus) =>
    apiError("CONFLICT", "RESERVATION_NOT_EDITABLE", {
      message: `Not changed: the delivery fee of a ${status} reservation cannot be changed, only that of a pending, quote, confirmed or ongoing one. Nothing was written.`,
      i18nKey: "errors.deliveryFeeReservationClosed",
      details: { id, status, editable: ["pending", "quote", "confirmed", "ongoing"] },
    }),
  archived: (id: string) =>
    apiError("CONFLICT", "RESERVATION_ARCHIVED", {
      message:
        "Not changed: this reservation is archived, and its amounts stay as they were. Nothing was written.",
      i18nKey: "errors.reservationArchived",
      details: { reservationId: id },
    }),
  /** Booked through the marketplace, which agreed the price with the customer. */
  marketplace: (id: string) =>
    apiError("CONFLICT", "RESERVATION_MARKETPLACE_PRICE", {
      message:
        "Not changed: this reservation was booked through the marketplace, which set its price. Nothing was written.",
      i18nKey: "errors.deliveryFeeMarketplace",
      details: { id },
    }),
  /** A non-zero digit past the minor unit of the reservation's currency. */
  amountTooPrecise: (currency: string) =>
    apiError("BAD_REQUEST", "DELIVERY_FEE_INVALID", {
      message: `Not changed: this amount has more decimals than ${currency} allows.`,
      i18nKey: "errors.amountTooPrecise",
      details: { currency },
    }),
  /** Another save landed since the dashboard's form read the reservation. */
  changedMeanwhile: (id: string) =>
    apiError("CONFLICT", "RESERVATION_CHANGED", {
      message:
        "Not changed: the reservation was changed since it was read. Read it again, then try again.",
      i18nKey: "errors.reservationChangedMeanwhile",
      details: { id },
    }),
  /** A leg goes to an address no distance was kept for: the rates have nothing to price. */
  distanceUnknown: (id: string, leg: "outbound" | "return") =>
    apiError("CONFLICT", "DELIVERY_DISTANCE_UNKNOWN", {
      message: `Not changed: no distance was kept for this reservation's ${leg} address, so the store's rates cannot price it. Choose the address again from the reservation's page in the dashboard, or set the amount by hand. Nothing was written.`,
      i18nKey:
        leg === "outbound" ? "errors.deliveryAddressNotChosen" : "errors.returnAddressNotChosen",
      details: { id, leg },
    }),
} as const;
