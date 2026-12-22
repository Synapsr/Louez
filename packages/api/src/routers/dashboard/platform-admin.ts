import {
  updatePlatformAdminSettingsInput,
  updatePlatformAdminSettingsOutput,
} from "../../contracts/platform-admin-settings";
import { missingTransport } from "../../platform/procedures";
import { sessionStoreProcedure } from "./session-procedures";

/** What platform staff alone do on a store, from its settings. */
const updateStoreSettings = sessionStoreProcedure("settings.updatePlatformAdmin", {
  domain: "settings",
  level: "write",
})
  .meta({ platformAdmin: true })
  .input(updatePlatformAdminSettingsInput)
  .output(updatePlatformAdminSettingsOutput)
  .handler(async ({ context, input }) => {
    if (!context.ports.platformAdminSettings) throw missingTransport();
    await context.ports.platformAdminSettings.update(context.store, input);
    return { ok: true as const };
  });

export const dashboardPlatformAdminRouter = { updateStoreSettings };
