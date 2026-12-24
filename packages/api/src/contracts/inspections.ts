import {
  completeInspectionSchema,
  createInspectionSchema,
  inspectionSettingsSchema,
} from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/**
 * A reservation's departure and return inspections, as the dashboard writes
 * them; the customer signs a completed one on a signing link (contracts/signing.ts).
 */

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

/** A completed or signed inspection, opened again as a draft to correct. */
export const reopenInspectionInput = z.object({
  id: z.string().min(1).max(64).describe("The reservation."),
  inspectionType: z
    .enum(["departure", "return"])
    .describe("Its departure inspection, or its return inspection."),
});
export const reopenInspectionOutput = z.object({ ok: z.literal(true) });

export const updateInspectionSettingsInput = inspectionSettingsSchema;
export const updateInspectionSettingsOutput = z.object({ ok: z.literal(true) });

export const inspectionErrors = {
  notFound: (id: string) =>
    apiError("NOT_FOUND", "INSPECTION_NOT_FOUND", {
      message: `This store has no inspection ${id}.`,
      i18nKey: "errors.inspectionNotFound",
      details: { id },
    }),
  /** The reservation has no inspection of that type yet. */
  missing: (reservationId: string, inspectionType: "departure" | "return") =>
    apiError("NOT_FOUND", "INSPECTION_NOT_FOUND", {
      message: `This reservation has no ${inspectionType} inspection.`,
      i18nKey: "errors.inspectionNotFound",
      details: { reservationId, inspectionType },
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
};
