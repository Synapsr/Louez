import {
  completeInspectionInput,
  completeInspectionOutput,
  createInspectionInput,
  createInspectionOutput,
  signInspectionInput,
  signInspectionOutput,
  updateInspectionSettingsInput,
  updateInspectionSettingsOutput,
} from "../../contracts/inspections";
import type { ProcedureScope } from "../../platform/permissions";
import {
  completeInspection,
  createInspection,
  signInspection,
  updateInspectionSettings,
  type InspectionCaller,
} from "../../services/inspections";
import type { ProductContext } from "./product-context";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsActor, settingsUpdated } from "./settings-context";

/** A reservation's inspections, and whether and how the store does them. */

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

const sign = sessionStoreProcedure("inspections.sign", WRITE)
  .input(signInspectionInput)
  .output(signInspectionOutput)
  .handler(async ({ context, input: { inspectionId, ...signature } }) => {
    await signInspection(inspectionCaller(context), inspectionId, signature);
    return { ok: true as const };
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

export const dashboardInspectionsRouter = { create, complete, sign, updateSettings };
