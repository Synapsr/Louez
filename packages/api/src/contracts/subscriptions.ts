import { z } from "zod";

import { apiError } from "../platform/errors";

/**
 * The store's Louez plan, as the dashboard's plan pages buy, change and end it. Stripe
 * and the plans stay in the app (`ApiPorts.subscriptions`).
 */

const interval = z.enum(["monthly", "yearly"]);
const planSlug = z.string().min(1).max(50);

/**
 * The affiliate code the browser holds (Klibon). Never a reason to refuse a purchase: the
 * app drops a value without Klibon's shape.
 */
const affiliateReferral = z.string().nullable().optional();

export const planChoiceSchema = z.object({
  planSlug,
  interval,
  /** The version of the offer the card showed, when the plan is bought at its price. */
  offerVersion: z.int().min(1).max(4_294_967_295).optional(),
});
export type PlanChoice = z.infer<typeof planChoiceSchema>;

export const planChangeSchema = z.object({
  planSlug,
  interval,
  /** The live subscription's currency, which Stripe cannot change. */
  currency: z.string().regex(/^[a-z]{3}$/),
});
export type PlanChange = z.infer<typeof planChangeSchema>;

export const createPlanCheckoutInput = planChoiceSchema.extend({ affiliateReferral });
/** `url` is null when Stripe gives the page none. */
export const subscriptionPageOutput = z.object({ url: z.string().nullable() });

export const previewPlanChangeInput = planChangeSchema;
/**
 * What the change does: `now`, with the amount Stripe charges at once in the currency's
 * minor units (0 during a trial), `at_period_end`, with the day the new plan starts, or
 * `checkout` when the store has no live subscription left: the plan is then bought.
 */
export const previewPlanChangeOutput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("now"), amountDue: z.number(), currency: z.string() }),
  z.object({ kind: z.literal("at_period_end"), at: z.date() }),
  z.object({ kind: z.literal("checkout") }),
]);
export type PlanChangePreviewAnswer = z.infer<typeof previewPlanChangeOutput>;

export const changePlanInput = planChangeSchema.extend({ affiliateReferral });
/** `url`: the store had no live subscription left, and buys the plan on that page. */
export const changePlanOutput = z.union([
  z.object({ success: z.literal(true) }),
  subscriptionPageOutput,
]);
export type ChangePlanAnswer = z.infer<typeof changePlanOutput>;

export const subscriptionActionInput = z.object({});
export const subscriptionActionOutput = z.object({ success: z.literal(true) });

/** `deferred`: the plan runs to the end of its paid period first. */
export const switchToPayAsYouGoOutput = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("immediate") }),
  z.object({ mode: z.literal("deferred"), effectiveAt: z.date().nullable() }),
]);
export type SwitchToPayAsYouGoAnswer = z.infer<typeof switchToPayAsYouGoOutput>;

export const subscriptionErrors = {
  /** The offer's price changed since the page was loaded; the page has its own words for it. */
  offerChanged: () =>
    apiError("CONFLICT", "SUBSCRIPTION_OFFER_CHANGED", {
      message: "The offer changed since the page was loaded. Reload it to see the current one.",
    }),
  /** A second checkout beside a live subscription, another currency, a subscription Louez did not make. */
  unsupported: () =>
    apiError("CONFLICT", "SUBSCRIPTION_CHANGE_UNSUPPORTED", {
      message: "The store's subscription does not allow this change.",
      i18nKey: "errors.unsupportedOperation",
    }),
  paymentFailed: () =>
    apiError("CONFLICT", "PLAN_PAYMENT_FAILED", {
      message: "The card was declined for the plan's price difference. The plan has not changed.",
      i18nKey: "errors.planPaymentFailed",
    }),
  paymentConfirmationRequired: () =>
    apiError("CONFLICT", "PLAN_PAYMENT_CONFIRMATION_REQUIRED", {
      message:
        "The bank asks to confirm the payment of the price difference, which cannot be done here. The plan has not changed.",
      i18nKey: "errors.planPaymentConfirmationRequired",
    }),
  noPaymentMethod: () =>
    apiError("CONFLICT", "PLAN_NO_PAYMENT_METHOD", {
      message: "There is no card to charge the price difference to. The plan has not changed.",
      i18nKey: "errors.planNoPaymentMethod",
    }),
  /** No plan change waits for the end of the paid period any more. */
  changeNoLongerPending: () =>
    apiError("CONFLICT", "PLAN_CHANGE_NO_LONGER_PENDING", {
      message: "No plan change is waiting: it has started, or was dropped.",
      i18nKey: "errors.planChangeNoLongerPending",
    }),
};
