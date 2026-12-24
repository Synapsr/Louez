import {
  completeInspectionInput,
  completeInspectionOutput,
  createInspectionInput,
  createInspectionOutput,
  reopenInspectionInput,
  reopenInspectionOutput,
  updateInspectionSettingsInput,
  updateInspectionSettingsOutput,
} from "../../contracts/inspections";
import { reservationErrors } from "../../contracts/reservations";
import type { ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import { hidesTestReservation } from "../../platform/test-reservation-visibility";
import {
  completeInspection,
  createInspection,
  reopenInspection,
  updateInspectionSettings,
  type InspectionCaller,
} from "../../services/inspections";
import type { ProductContext } from "./product-context";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsActor, settingsUpdated } from "./settings-context";

/**
 * A reservation's inspections, and whether and how the store does them. The
 * customer signs a completed report on a signing link (reservation-signing.ts);
 * a report reopened to correct is signed again, as its next version. The
 * wizard's steps are the dashboard's; reopening is on every transport, as the
 * signing links it closes are.
 */

const WRITE: ProcedureScope = { domain: "reservations", level: "write" };

const inspectionCaller = (context: ProductContext): InspectionCaller => ({
  userId: context.actor.credential.userId,
  store: settingsActor(context).store,
  ports: context.ports,
});

const create = sessionStoreProcedure("inspections.create", WRITE)
  .input(createInspectionInput)
  .output(createInspectionOutput)
  .handler(({ context, input }) => createInspection(inspectionCaller(context), input));

const complete = sessionStoreProcedure("inspections.complete", WRITE)
  .input(completeInspectionInput)
  .output(completeInspectionOutput)
  .handler(({ context, input: { inspectionId, ...outcome } }) =>
    completeInspection(inspectionCaller(context), inspectionId, outcome),
  );

const REOPEN_NOTE =
  "Its signed versions stay as they were; its signing links close, and the corrected report is signed on a new link as its next version. A signature recorded before Louez kept signed reports, whose PDF was not kept, is set aside with its date, address and drawn signature, and keeps its version number. A draft is left as it is. Refused with INSPECTION_NOT_FOUND when the reservation has no such inspection.";

const reopen = storeProcedure
  .meta({
    capability: "inspections.reopen",
    scope: WRITE,
    mcp: {
      name: "reservations_reopen_inspection",
      title: "Reopen Inspection",
      description: `Open a reservation's completed or signed departure or return inspection again as a draft, for the team to correct it in the dashboard. ${REOPEN_NOTE}`,
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/inspections/{inspectionType}/reopen",
    description: `Opens the reservation's completed or signed departure or return inspection again as a draft, to correct it. ${REOPEN_NOTE}`,
  })
  .input(reopenInspectionInput)
  .output(reopenInspectionOutput)
  .handler(async ({ context, input }) => {
    if (await hidesTestReservation(context.actor, input.id)) {
      throw reservationErrors.notFound(input.id);
    }
    return reopenInspection(inspectionCaller(context), {
      reservationId: input.id,
      type: input.inspectionType,
    });
  });

const updateSettings = sessionStoreProcedure("settings.updateInspections", {
  domain: "settings",
  level: "write",
  role: "manage_settings",
})
  .input(updateInspectionSettingsInput)
  .output(updateInspectionSettingsOutput)
  .handler(async ({ context, input }) => {
    await updateInspectionSettings(context.actor.storeId, input);
    settingsUpdated(context, "inspections");
    return { ok: true as const };
  });

export const dashboardInspectionsRouter = { create, complete, reopen, updateSettings };
