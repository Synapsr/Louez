import {
  completeInspectionSchema,
  createInspectionSchema,
  inspectionSettingsSchema,
  signInspectionSchema,
} from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** A reservation's departure and return inspections, as the dashboard writes them. */

const inspectionId = z.string().min(1).max(64);

/** The whole inspection as the wizard filled it; a photo is the file name of its upload. */
export const createInspectionInput = createInspectionSchema;
export const createInspectionOutput = z.object({ inspectionId: z.string() });

export const completeInspectionInput = completeInspectionSchema.extend({ inspectionId });

/** The units a return found damaged, for the store to take out of service. */
export const repairDowntimeSuggestionSchema = z.object({
  units: z.array(
    z.object({
      id: z.string(),
      identifier: z.string(),
      productName: z.string(),
      productId: z.string(),
    }),
  ),
});
export type RepairDowntimeSuggestion = z.infer<typeof repairDowntimeSuggestionSchema>;

export const completeInspectionOutput = z.object({
  /** Null when no unit came back damaged, and always on a departure or a test reservation. */
  repairDowntimeSuggestion: repairDowntimeSuggestionSchema.nullable(),
});

/** The customer's signature, drawn on the store's device: an image as a data URL. */
export const signInspectionInput = signInspectionSchema.extend({ inspectionId });
export const signInspectionOutput = z.object({ ok: z.literal(true) });

export const updateInspectionSettingsInput = inspectionSettingsSchema;
export const updateInspectionSettingsOutput = z.object({ ok: z.literal(true) });

export const inspectionErrors = {
  notFound: (id: string) =>
    apiError("NOT_FOUND", "INSPECTION_NOT_FOUND", {
      message: `This store has no inspection ${id}.`,
      i18nKey: "errors.inspectionNotFound",
      details: { id },
    }),
  /** One departure and one return per reservation. */
  alreadyExists: (id: string) =>
    apiError("CONFLICT", "INSPECTION_ALREADY_EXISTS", {
      message: "This reservation already has an inspection of this type.",
      i18nKey: "errors.inspectionAlreadyExists",
      details: { id },
    }),
  /** A line that is not the reservation's, or a unit that is not on that line. */
  itemInvalid: (reservationItemId: string) =>
    apiError("BAD_REQUEST", "INSPECTION_ITEM_INVALID", {
      message: "An inspected line or unit is not on this reservation.",
      i18nKey: "errors.invalidData",
      details: { reservationItemId },
    }),
  alreadyCompleted: (id: string) =>
    apiError("CONFLICT", "INSPECTION_ALREADY_COMPLETED", {
      message: "This inspection is already completed.",
      i18nKey: "errors.inspectionAlreadyCompleted",
      details: { id },
    }),
  alreadySigned: (id: string) =>
    apiError("CONFLICT", "INSPECTION_ALREADY_SIGNED", {
      message: "This inspection is already signed.",
      i18nKey: "errors.inspectionAlreadySigned",
      details: { id },
    }),
};
