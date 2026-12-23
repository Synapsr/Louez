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
import type { ProcedureScope } from "../../platform/permissions";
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
 * a report reopened to correct is signed again, as its next version.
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

const reopen = sessionStoreProcedure("inspections.reopen", WRITE)
  .input(reopenInspectionInput)
  .output(reopenInspectionOutput)
  .handler(({ context, input }) => reopenInspection(inspectionCaller(context), input.inspectionId));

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
