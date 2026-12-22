import { z } from "zod";

import { apiError } from "../platform/errors";

/** What platform staff set on a store, for its billing by Louez. */

const paygTierSchema = z.object({
  upToCount: z.number().int().positive().nullable(),
  priceCents: z.number().int().min(0).max(1_000_000),
});

const payAsYouGoConfigSchema = z.object({
  flatRateCents: z.number().int().min(0).max(1_000_000).nullable(),
  tiers: z
    .array(paygTierSchema)
    .max(20)
    .superRefine((tiers, ctx) => {
      // Reject contradictory ladders: at most one open-ended band and no two
      // bands sharing the same upper bound (would make the total order-dependent).
      const bounds = tiers.map((tier) => tier.upToCount).filter((count) => count !== null);
      if (new Set(bounds).size !== bounds.length) {
        ctx.addIssue({ code: "custom", message: "Duplicate tier limit" });
      }
      if (tiers.filter((tier) => tier.upToCount === null).length > 1) {
        ctx.addIssue({ code: "custom", message: "Multiple open-ended tiers" });
      }
    }),
  currency: z.string().length(3),
});

const billingFields = {
  billingMode: z.enum(["subscription", "pay_as_you_go"]),
  payAsYouGoConfig: payAsYouGoConfigSchema,
  /** Welcome allowance: number of free reservations gifted to the store. */
  freeReservationsGranted: z.number().int().min(0).max(100_000),
};

export const updatePlatformAdminSettingsInput = z.object({
  trialDays: z.number().int().min(0).max(365),
  discountPercent: z.number().int().min(0).max(100),
  discountDurationMonths: z.number().int().min(0).max(120),
  ...billingFields,
  /**
   * The billing values the form was loaded with. Only the billing fields the admin changed
   * are written, so a save never overwrites a referral reward granted in the meantime, nor
   * re-saves pricing nobody edited.
   */
  loaded: z.object(billingFields),
});
export type UpdatePlatformAdminSettingsInput = z.infer<typeof updatePlatformAdminSettingsInput>;
export const updatePlatformAdminSettingsOutput = z.object({ ok: z.literal(true) });

export const platformAdminSettingsErrors = {
  billingOff: () =>
    apiError("CONFLICT", "PLATFORM_BILLING_OFF", {
      message: "This instance has no platform billing to set.",
      i18nKey: "errors.billingOff",
    }),
  couponFailed: () =>
    apiError("CONFLICT", "STRIPE_COUPON_FAILED", {
      message: "Stripe did not create the discount's coupon; nothing was saved.",
      i18nKey: "errors.stripeCouponFailed",
    }),
};
