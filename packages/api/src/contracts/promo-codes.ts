import { promoCodeServerSchema } from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** The store's promo codes, as the dashboard writes them. */

const promoCodeId = z.string().min(1).max(64);

export const createPromoCodeInput = promoCodeServerSchema;
export type PromoCodeInput = z.infer<typeof createPromoCodeInput>;
/** The id, for a caller that links the new code at once (a partner's perk). */
export const createPromoCodeOutput = z.object({ id: z.string() });

/** The whole code: what the form shows replaces what was saved. */
export const updatePromoCodeInput = z.object({ promoCodeId, promoCode: promoCodeServerSchema });
export const promoCodeIdInput = z.object({ promoCodeId });
export const promoCodeWriteOutput = z.object({ ok: z.literal(true) });

export const promoCodeErrors = {
  notFound: (id: string) =>
    apiError("NOT_FOUND", "PROMO_CODE_NOT_FOUND", {
      message: `This store has no promo code ${id}.`,
      i18nKey: "errors.notFound",
      details: { id },
    }),
  /** Codes compare without their case. */
  duplicate: (code: string) =>
    apiError("CONFLICT", "PROMO_CODE_DUPLICATE", {
      message: `This store already has a promo code ${code}.`,
      i18nKey: "errors.promoCodeDuplicate",
      details: { code },
    }),
};
