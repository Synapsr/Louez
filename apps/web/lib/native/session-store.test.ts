import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import {
  getNativeSession,
  publishNativeSession,
  resetNativeSession,
  subscribeNativeSession,
} from "./session-store";
import { SIGNED_OUT_SESSION, type NativeSessionSummary } from "./session-summary";

const session = (storeId: string | null): NativeSessionSummary => ({
  signedIn: true,
  userId: "alice",
  sessionKey: "key",
  storeId,
  storeUrl: storeId ? `https://${storeId}.example.test` : null,
});

beforeEach(() => resetNativeSession());

test("a store created after the document loaded reaches the app once the dashboard says it", () => {
  let changes = 0;
  const unsubscribe = subscribeNativeSession(() => changes++);
  // The onboarding page loaded before the store existed.
  publishNativeSession("document", session(null));
  // Client navigation to the dashboard: the document says nothing new.
  publishNativeSession("dashboard", session("new-store"));
  publishNativeSession("document", session(null));
  assert.equal(getNativeSession()?.storeId, "new-store");
  assert.equal(changes, 2);
  unsubscribe();
});

test("a refreshed document that changed wins over the dashboard's older word", () => {
  publishNativeSession("dashboard", session("a"));
  publishNativeSession("document", session("a"));
  publishNativeSession("document", session("b"));
  assert.equal(getNativeSession()?.storeId, "b");
  publishNativeSession("document", SIGNED_OUT_SESSION);
  assert.equal(getNativeSession()?.signedIn, false);
});
