import assert from "node:assert/strict";
import { test } from "node:test";

import {
  isHandoffRefusedInNativeApp,
  isNativeAppRequest,
  isRefusedInNativeApp,
  nativeAppPurchaseRefusal,
} from "./native-app-policy";

// Inside the Louez app no procedure starts a purchase (App Store 3.1.1, Google Play).

test("the billing card and the plan offer are refused, by path and by capability", () => {
  assert.equal(isRefusedInNativeApp(["dashboard", "billing", "startCardSetup"]), true);
  assert.equal(isRefusedInNativeApp(["dashboard", "billing", "startPlanOffer"]), true);
  assert.equal(isRefusedInNativeApp(["v1", "anything"], "billing.startPlanOffer"), true);
  assert.equal(isRefusedInNativeApp(["dashboard", "billing", "openCardSetup"]), true);
  for (const name of [
    "createCheckout",
    "changePlan",
    "openCustomerPortal",
    "openBillingPortal",
    "switchToPayAsYouGo",
    "reactivate",
  ]) {
    assert.equal(isRefusedInNativeApp(["dashboard", "subscriptions", name]), true, name);
  }
});

test("AI credits and a rented number are refused, a number the store owns is linked", () => {
  for (const name of [
    "createCreditTopupCheckout",
    "updateCreditsAutoTopup",
    "provisionVoiceNumber",
  ]) {
    assert.equal(isRefusedInNativeApp(["dashboard", "ai", name]), true, name);
    assert.equal(isRefusedInNativeApp(["v1", "anything"], `ai.${name}`), true, name);
  }
  assert.equal(isRefusedInNativeApp(["dashboard", "ai", "linkVoiceNumber"]), false);
});

test("reading the billing and the store's daily work stay allowed", () => {
  assert.equal(isRefusedInNativeApp(["dashboard", "billing", "getStatus"]), false);
  assert.equal(isRefusedInNativeApp(["dashboard", "reservations", "updateStatus"]), false);
  assert.equal(isRefusedInNativeApp(["dashboard", "payments", "startStripeOnboarding"]), false);
  assert.equal(isRefusedInNativeApp(["dashboard", "stripeAccount", "openOnboarding"]), false);
  assert.equal(isRefusedInNativeApp(["dashboard", "subscriptions", "cancel"]), false);
});

test("of the handoffs, only the billing card is refused", () => {
  assert.equal(isHandoffRefusedInNativeApp("billing_card_setup"), true);
  for (const kind of [
    "stripe_connect_onboarding",
    "stripe_dashboard",
    "team_invitation",
    "operation_approval",
  ] as const) {
    assert.equal(isHandoffRefusedInNativeApp(kind), false, kind);
  }
});

test("the app is known by its user agent or its marker cookie", () => {
  const app = new Headers({
    "user-agent": "Mozilla/5.0 (Linux; Android 16) Mobile LouezApp/1.0.0 (android; protocol 1)",
  });
  assert.equal(isNativeAppRequest(app), true);
  assert.equal(isNativeAppRequest(new Headers({ cookie: "a=1; louez_native_app=ios" })), true);
  assert.equal(isNativeAppRequest(new Headers({ cookie: "louez_native_app=other" })), false);
  assert.equal(
    isNativeAppRequest(new Headers({ "user-agent": "Mozilla/5.0 (iPhone) Safari/604.1" })),
    false,
  );
  assert.equal(isNativeAppRequest(new Headers()), false);
});

test("the refusal carries its message key and code", () => {
  const error = nativeAppPurchaseRefusal();
  assert.equal(error.code, "FORBIDDEN");
  assert.equal(error.message, "errors.nativeAppPurchaseUnavailable");
  assert.deepEqual(error.data, { code: "NATIVE_APP_PURCHASE_REFUSED" });
});
