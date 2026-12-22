import { z } from "zod";

import { apiError } from "../platform/errors";

/** SMS credits bought by the store, on top of its plan's. */

export const createSmsTopupCheckoutInput = z.object({
  /** One of the packs on sale. */
  quantity: z.number(),
  /** The buyer's language, for the wording of the Stripe page. */
  locale: z.string(),
});
/** Where the browser goes to pay; the billing pages when the store has no card yet. */
export const createSmsTopupCheckoutOutput = z.object({ url: z.string() });

export const smsErrors = {
  invalidPackage: (quantity: number) =>
    apiError("BAD_REQUEST", "SMS_TOPUP_PACKAGE_INVALID", {
      message: `There is no pack of ${quantity} SMS on sale.`,
      details: { quantity },
    }),
  topupNotAvailable: () =>
    apiError("FORBIDDEN", "SMS_TOPUP_NOT_AVAILABLE", {
      message: "SMS top-up not available for your plan.",
    }),
  checkoutFailed: () =>
    apiError("CONFLICT", "SMS_TOPUP_CHECKOUT_FAILED", {
      message: "The payment page could not be opened.",
      retryable: true,
    }),
};
