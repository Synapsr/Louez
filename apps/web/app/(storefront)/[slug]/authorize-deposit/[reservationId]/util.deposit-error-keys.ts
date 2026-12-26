import type { DepositAuthorizationError } from "./actions";

/** Why a deposit cannot be left now, under `storefront.authorizeDeposit`. */
export const DEPOSIT_ERROR_KEYS: Record<DepositAuthorizationError, string> = {
  store_not_found: "errors.generic",
  reservation_not_found: "errors.notFound",
  invalid_token: "errors.invalidToken",
  stripe_not_configured: "errors.stripeNotConfigured",
  deposit_already_authorized: "errors.alreadyAuthorized",
  no_deposit_required: "errors.noDepositRequired",
  payment_intent_creation_failed: "paymentInitError",
  refused_by_processor: "errors.refusedByProcessor",
  not_authorized: "errors.notAuthorized",
  confirmation_failed: "confirmationError",
};
