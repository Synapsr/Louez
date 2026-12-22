import { ORPCError } from "@orpc/server";

import type { HandoffKind } from "../contracts/handoffs";

/**
 * No purchase inside the Louez app (App Store 3.1.1 and 3.1.3(f), Google Play
 * payments policy): a dashboard session calling from the app's web view is
 * refused every procedure that starts one. The same rule as the dashboard's
 * (apps/web lib/native/purchases.ts), which also hides the buttons.
 *
 * The app is known by its user agent (`LouezApp/<version> (<ios|android>;
 * protocol <n>)`) or, for requests that lose it, the marker cookie the
 * dashboard sets when it sees it. Both mirror apps/web lib/native/protocol.ts,
 * which a parity test keeps in step.
 */

/** Procedures by router path, matched on the end of the full path (as demo-store-policy.ts). */
export const NATIVE_APP_REFUSED_PROCEDURES: readonly string[] = [
  "billing.startCardSetup",
  "billing.openCardSetup",
  "billing.startPlanOffer",
  "subscriptions.createCheckout",
  "subscriptions.changePlan",
  "subscriptions.openCustomerPortal",
  "subscriptions.openBillingPortal",
  "subscriptions.switchToPayAsYouGo",
  "subscriptions.reactivate",
  "sms.createTopupCheckout",
  "ai.createCreditTopupCheckout",
  "ai.updateCreditsAutoTopup",
  // A rented number is paid in credits every month. Linking one the store owns stays open.
  "ai.provisionVoiceNumber",
];

/** The same refusals by capability (`meta.capability` of a store procedure). */
export const NATIVE_APP_REFUSED_CAPABILITIES: readonly string[] = [
  "billing.startCardSetup",
  "billing.startPlanOffer",
  "billing.createCheckout",
  "billing.changePlan",
  "billing.openCustomerPortal",
  "billing.openBillingPortal",
  "billing.switchToPayAsYouGo",
  "billing.reactivateSubscription",
  "sms.createTopupCheckout",
  "ai.createCreditTopupCheckout",
  "ai.updateCreditsAutoTopup",
  "ai.provisionVoiceNumber",
];

/** Mirrors `parseLouezAppUserAgent` (apps/web lib/native/protocol.ts). */
export const NATIVE_APP_USER_AGENT_PATTERN =
  /LouezApp\/[0-9A-Za-z.+-]{1,32} \((?:ios|android); protocol \d{1,4}\)/;
/** Mirrors `LOUEZ_NATIVE_COOKIE` (apps/web lib/native/protocol.ts); its value is the platform. */
export const NATIVE_APP_COOKIE = "louez_native_app";

/**
 * Handoff kinds whose provider flow is a purchase: the card Louez bills. Their
 * page shows no form inside the app and their `continue` route refuses them.
 */
export const NATIVE_APP_REFUSED_HANDOFF_KINDS: readonly HandoffKind[] = ["billing_card_setup"];

const REFUSED = new Set(NATIVE_APP_REFUSED_PROCEDURES);
const REFUSED_CAPABILITIES = new Set(NATIVE_APP_REFUSED_CAPABILITIES);

/** Whether a handoff's provider flow is a purchase, refused inside the app. */
export function isHandoffRefusedInNativeApp(kind: HandoffKind): boolean {
  return NATIVE_APP_REFUSED_HANDOFF_KINDS.includes(kind);
}

/** Whether a procedure, by its router path or its capability, starts a purchase. */
export function isRefusedInNativeApp(path: readonly string[], capability?: string): boolean {
  if (capability && REFUSED_CAPABILITIES.has(capability)) return true;
  for (let start = 0; start < path.length - 1; start++) {
    if (REFUSED.has(path.slice(start).join("."))) return true;
  }
  return false;
}

function hasMarkerCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => {
    const separator = part.indexOf("=");
    if (separator === -1) return false;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    return name === NATIVE_APP_COOKIE && (value === "ios" || value === "android");
  });
}

/** Whether the request comes from the Louez app: its user agent, or its marker cookie. */
export function isNativeAppRequest(headers: Headers): boolean {
  return (
    NATIVE_APP_USER_AGENT_PATTERN.test(headers.get("user-agent") ?? "") ||
    hasMarkerCookie(headers.get("cookie"))
  );
}

/** The refusal the app gets, translated by the dashboard (`errors.nativeAppPurchaseUnavailable`). */
export function nativeAppPurchaseRefusal(): ORPCError<
  "FORBIDDEN",
  { code: "NATIVE_APP_PURCHASE_REFUSED" }
> {
  return new ORPCError("FORBIDDEN", {
    message: "errors.nativeAppPurchaseUnavailable",
    data: { code: "NATIVE_APP_PURCHASE_REFUSED" },
  });
}
