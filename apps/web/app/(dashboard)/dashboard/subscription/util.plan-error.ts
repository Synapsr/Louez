import { apiErrorCode, apiErrorText } from "@/lib/orpc/errors";

/**
 * Why a plan action was refused, in the owner's language: the offer that changed in the
 * plan page's own words, any other error in its own, else the generic one.
 */
export const planErrorText = (
  error: unknown,
  tPlan: (key: "discount.changed") => string,
  tErrors: Parameters<typeof apiErrorText>[1],
): string =>
  apiErrorCode(error) === "SUBSCRIPTION_OFFER_CHANGED"
    ? tPlan("discount.changed")
    : apiErrorText(error, tErrors);
