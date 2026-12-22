import {
  reassignReservationItemUnitSchema,
  storefrontAvailabilityInputSchema,
  storefrontAvailabilityOutputSchema,
} from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** What the dashboard does on a reservation beside its status, dates and payments. */

const reservationId = z.string().length(21);

/** The stock of a period, for a reservation typed in the dashboard. */
export const checkAvailabilityInput = storefrontAvailabilityInputSchema;
export const checkAvailabilityOutput = storefrontAvailabilityOutputSchema;

export const generateAccessUrlInput = z.object({ reservationId: z.string().min(1).max(64) });
/** The customer's page of the reservation: the link signs them in. */
export const generateAccessUrlOutput = z.object({ url: z.string() });

export const rejectReturnDateChangeInput = z.object({
  reservationId,
  requestId: z.string().length(21),
});
export const rejectReturnDateChangeOutput = z.object({ ok: z.literal(true) });

export const reassignItemUnitInput = reassignReservationItemUnitSchema;
export const reassignItemUnitOutput = z.object({ ok: z.literal(true) });

/** Facts of a refused move that the dialog reads. */
export const itemUnitRefusalDetailsSchema = z.object({ failedUnitIds: z.array(z.string()) });

export const dateChangeRequestErrors = {
  /** Unknown, or already answered. */
  notPending: (id: string) =>
    apiError("CONFLICT", "DATE_CHANGE_REQUEST_NOT_PENDING", {
      message: `This reservation has no pending return-date request ${id}.`,
      i18nKey: "errors.generic",
      details: { id },
    }),
};

export const itemUnitErrors = {
  /** The line, or the unit it holds, is not there (any more). */
  notFound: () =>
    apiError("NOT_FOUND", "RESERVATION_ITEM_UNIT_NOT_FOUND", {
      message: "This store has no such reservation line holding this unit.",
      i18nKey: "errors.notFound",
    }),
  sameUnit: () =>
    apiError("BAD_REQUEST", "RESERVATION_ITEM_SAME_UNIT", {
      message: "The replacement is the unit the line already holds.",
      i18nKey: "errors.invalidData",
    }),
  /** `details.failedUnitIds`: the units that cannot serve the line, when one is named. */
  unitsInvalid: (failedUnitIds?: readonly string[]) =>
    apiError("CONFLICT", "RESERVATION_ITEM_UNITS_INVALID", {
      message: "One of the units cannot serve this reservation line.",
      i18nKey: "errors.invalidUnits",
      ...(failedUnitIds ? { details: { failedUnitIds } } : {}),
    }),
  otherProduct: (failedUnitIds: readonly string[]) =>
    apiError("CONFLICT", "RESERVATION_ITEM_UNIT_OTHER_PRODUCT", {
      message: "The units do not belong to the product of this reservation line.",
      i18nKey: "errors.unitProductMismatch",
      details: { failedUnitIds },
    }),
  otherCombination: (failedUnitIds: readonly string[]) =>
    apiError("CONFLICT", "RESERVATION_ITEM_UNIT_OTHER_COMBINATION", {
      message: "The replacement does not match the variant booked on this reservation line.",
      i18nKey: "errors.unitCombinationMismatch",
      details: { failedUnitIds },
    }),
  returned: (failedUnitIds: readonly string[]) =>
    apiError("CONFLICT", "RESERVATION_ITEM_UNIT_RETURNED", {
      message: "This unit has already come back: cancel its return first.",
      i18nKey: "errors.partialReturn.unitReturned",
      details: { failedUnitIds },
    }),
  /** The one refusal `overrideTurnoverBuffer` lifts. */
  bufferConflict: (failedUnitIds: readonly string[]) =>
    apiError("CONFLICT", "RESERVATION_ITEM_UNIT_BUFFER_CONFLICT", {
      message:
        "The replacement is blocked only by the turnover buffer. Send overrideTurnoverBuffer to move the line anyway.",
      i18nKey: "errors.turnoverBufferConflict",
      details: { failedUnitIds },
    }),
};
