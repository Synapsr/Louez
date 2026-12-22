import {
  createPromoCodeInput,
  createPromoCodeOutput,
  promoCodeIdInput,
  promoCodeWriteOutput,
  updatePromoCodeInput,
} from "../../contracts/promo-codes";
import type { ProcedureScope } from "../../platform/permissions";
import {
  createPromoCode,
  deletePromoCode,
  togglePromoCode,
  updatePromoCode,
} from "../../services/promo-codes";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsUpdated } from "./settings-context";

/** The store's promo codes: only members who manage settings write them. */
const WRITE: ProcedureScope = { domain: "settings", level: "write", role: "manage_settings" };

const create = sessionStoreProcedure("settings.createPromoCode", WRITE)
  .input(createPromoCodeInput)
  .output(createPromoCodeOutput)
  .handler(async ({ context, input }) => {
    const created = await createPromoCode(context.actor.storeId, input);
    settingsUpdated(context, "promoCodes");
    return created;
  });

const update = sessionStoreProcedure("settings.updatePromoCode", WRITE)
  .input(updatePromoCodeInput)
  .output(promoCodeWriteOutput)
  .handler(async ({ context, input }) => {
    await updatePromoCode(context.actor.storeId, input.promoCodeId, input.promoCode);
    settingsUpdated(context, "promoCodes");
    return { ok: true as const };
  });

const toggle = sessionStoreProcedure("settings.togglePromoCode", WRITE)
  .input(promoCodeIdInput)
  .output(promoCodeWriteOutput)
  .handler(async ({ context, input }) => {
    await togglePromoCode(context.actor.storeId, input.promoCodeId);
    settingsUpdated(context, "promoCodes");
    return { ok: true as const };
  });

const remove = sessionStoreProcedure("settings.deletePromoCode", WRITE)
  .meta({ sensitive: "destructive" })
  .input(promoCodeIdInput)
  .output(promoCodeWriteOutput)
  .handler(async ({ context, input }) => {
    await deletePromoCode(context.actor.storeId, input.promoCodeId);
    settingsUpdated(context, "promoCodes");
    return { ok: true as const };
  });

export const dashboardPromoCodesRouter = { create, update, toggle, delete: remove };
