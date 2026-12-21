/**
 * No purchase inside the Louez app (App Store 3.1.1 and 3.1.3(f), Google Play
 * payments policy): neither the Louez plan, pay-as-you-go, nor AI credit or
 * SMS top-ups, nor the card Louez bills. The pages keep their information;
 * every button that starts a purchase is gone, and the server refuses it
 * anyway (purchase-guard.server.ts, packages/api platform/native-app-policy.ts).
 */

/** The message key of a purchase refused inside the app (same key as the API's refusal). */
export const NATIVE_PURCHASE_REFUSED_ERROR = "errors.nativeAppPurchaseUnavailable";
