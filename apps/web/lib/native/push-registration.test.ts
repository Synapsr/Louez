import assert from "node:assert/strict";
import { test } from "node:test";

import {
  NATIVE_PUSH_RESYNC_MS,
  forgetNativePushRecords,
  isNativePushTurnedOff,
  markNativePushSynced,
  nativePushRegistration,
  setNativePushTurnedOff,
  shouldResyncNativePush,
} from "./push-registration";

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
};

const TOKEN = "ExponentPushToken[abc]";

test("a store's token is sent once, then again after a day or when the token changes", () => {
  const storage = memoryStorage();
  const now = 1_000_000;
  assert.equal(shouldResyncNativePush({ storage, storeId: "s1", token: TOKEN, now }), true);
  markNativePushSynced({ storage, storeId: "s1", token: TOKEN, now });
  assert.equal(
    shouldResyncNativePush({ storage, storeId: "s1", token: TOKEN, now: now + 1000 }),
    false,
  );
  assert.equal(shouldResyncNativePush({ storage, storeId: "s2", token: TOKEN, now }), true);
  assert.equal(
    shouldResyncNativePush({ storage, storeId: "s1", token: "ExponentPushToken[new]", now }),
    true,
  );
  assert.equal(
    shouldResyncNativePush({
      storage,
      storeId: "s1",
      token: TOKEN,
      now: now + NATIVE_PUSH_RESYNC_MS,
    }),
    true,
  );
});

test("turned off stays off until turned on, and a sign-out forgets it all", () => {
  const storage = memoryStorage();
  setNativePushTurnedOff(storage, true);
  markNativePushSynced({ storage, storeId: "s1", token: TOKEN, now: 1 });
  storage.setItem("other", "kept");
  assert.equal(isNativePushTurnedOff(storage), true);
  forgetNativePushRecords(storage);
  assert.equal(isNativePushTurnedOff(storage), false);
  assert.equal(shouldResyncNativePush({ storage, storeId: "s1", token: TOKEN, now: 2 }), true);
  assert.equal(storage.getItem("other"), "kept");
});

test("only a granted permission with a token is registered", () => {
  const app = { platform: "ios" as const, appVersion: "1.0.0", locale: "fr" };
  const granted = {
    status: "granted" as const,
    token: TOKEN,
    installationId: "install-1",
    deviceName: "iPhone 17",
  };
  assert.deepEqual(nativePushRegistration(granted, app), {
    token: TOKEN,
    installationId: "install-1",
    platform: "ios",
    deviceName: "iPhone 17",
    appVersion: "1.0.0",
    locale: "fr",
  });
  assert.equal(nativePushRegistration({ ...granted, status: "denied" }, app), null);
  assert.equal(nativePushRegistration({ ...granted, token: null }, app), null);
});
