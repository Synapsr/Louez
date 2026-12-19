import assert from "node:assert/strict";
import { test } from "node:test";

import {
  NATIVE_APP_COOKIE,
  NATIVE_APP_USER_AGENT_PATTERN,
  nativeAppPurchaseRefusal,
} from "@louez/api/platform/native-app-policy";

import { LOUEZ_NATIVE_COOKIE, parseLouezAppUserAgent } from "./protocol";
import { NATIVE_PURCHASE_REFUSED_ERROR } from "./purchases";

// The API refuses purchases from the app on its own copy of the app's markers
// (packages/api platform/native-app-policy.ts): it must read them as the contract does.

test("the API knows the app by the same user agent and cookie as the contract", () => {
  assert.equal(NATIVE_APP_COOKIE, LOUEZ_NATIVE_COOKIE);
  for (const userAgent of [
    "Mozilla/5.0 (iPhone) Mobile LouezApp/1.0.0 (ios; protocol 1)",
    "Mozilla/5.0 (Linux; Android 16) LouezApp/2.10.3-beta+5 (android; protocol 12)",
    "Mozilla/5.0 LouezApp/1.0.0 (windows; protocol 1)",
    "Mozilla/5.0 LouezApp/1.0.0 (ios)",
    "Mozilla/5.0 (iPhone) Safari/604.1",
  ]) {
    assert.equal(
      NATIVE_APP_USER_AGENT_PATTERN.test(userAgent),
      parseLouezAppUserAgent(userAgent) !== null,
      userAgent,
    );
  }
});

test("the API's refusal and the server actions' say the same message", () => {
  assert.equal(nativeAppPurchaseRefusal().message, NATIVE_PURCHASE_REFUSED_ERROR);
});
