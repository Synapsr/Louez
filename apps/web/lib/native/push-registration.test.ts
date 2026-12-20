import assert from "node:assert/strict";
import { test } from "node:test";

import {
  NATIVE_PUSH_RESYNC_MS,
  forgetNativePushRecords,
  isNativePushRecordFor,
  isNativePushTurnedOff,
  markNativePushRegistered,
  markNativePushRevocationPending,
  nativePushRecordSnapshot,
  nativePushRegistration,
  pendingNativePushRevocation,
  registeredInstallationId,
  revokeNativePushOnDenial,
  setNativePushTurnedOff,
  settleNativePushRecords,
  shouldRegisterNativePush,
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
const alice = {
  userId: "alice",
  sessionKey: "session-1",
  installationId: "install-1",
  token: TOKEN,
};

test("a confirmed registration is sent again only for a new account, session, phone or token, or a day later", () => {
  const storage = memoryStorage();
  const now = 1_000_000;
  assert.equal(shouldRegisterNativePush(storage, alice, now), true);
  markNativePushRegistered(storage, alice, now);
  assert.equal(shouldRegisterNativePush(storage, alice, now + 1000), false);
  // Bob signs in on the same phone while Alice's day is not over.
  assert.equal(
    shouldRegisterNativePush(storage, { ...alice, userId: "bob", sessionKey: "bob-1" }, now + 1000),
    true,
  );
  // Alice signed in again (a password change ends the previous session).
  assert.equal(shouldRegisterNativePush(storage, { ...alice, sessionKey: "session-2" }, now), true);
  assert.equal(shouldRegisterNativePush(storage, { ...alice, installationId: "other" }, now), true);
  assert.equal(
    shouldRegisterNativePush(storage, { ...alice, token: "ExponentPushToken[new]" }, now),
    true,
  );
  assert.equal(shouldRegisterNativePush(storage, alice, now + NATIVE_PUSH_RESYNC_MS), true);
});

test("on only once the server confirmed it for this account and session", () => {
  const storage = memoryStorage();
  assert.equal(isNativePushRecordFor(nativePushRecordSnapshot(storage), alice), false);
  markNativePushRegistered(storage, alice, 1);
  const snapshot = nativePushRecordSnapshot(storage);
  assert.equal(isNativePushRecordFor(snapshot, alice), true);
  assert.equal(isNativePushRecordFor(snapshot, { ...alice, userId: "bob" }), false);
  assert.equal(isNativePushRecordFor("not json", alice), false);
});

test("a removal the server did not confirm waits, and a new registration makes it moot", () => {
  const storage = memoryStorage();
  markNativePushRegistered(storage, alice, 1);
  markNativePushRevocationPending(storage, alice.installationId);
  assert.equal(pendingNativePushRevocation(storage), alice.installationId);
  assert.equal(isNativePushRecordFor(nativePushRecordSnapshot(storage), alice), false);
  markNativePushRegistered(storage, alice, 2);
  assert.equal(pendingNativePushRevocation(storage), null);
});

test("denied in the phone's settings, a confirmed registration is marked for removal, not turned off", () => {
  const storage = memoryStorage();
  // Nothing was registered from this phone: nothing to remove.
  assert.equal(revokeNativePushOnDenial(storage), null);
  markNativePushRegistered(storage, alice, 1);
  assert.equal(revokeNativePushOnDenial(storage), alice.installationId);
  assert.equal(pendingNativePushRevocation(storage), alice.installationId);
  assert.equal(registeredInstallationId(storage), null);
  // Still pending after a removal the server did not confirm.
  assert.equal(revokeNativePushOnDenial(storage), alice.installationId);
  // Allowed again in the settings, the phone registers by itself.
  assert.equal(isNativePushTurnedOff(storage), false);
  assert.equal(shouldRegisterNativePush(storage, alice, 2), true);
});

test("turned off stays off until turned on, and a sign-out forgets it all once the installation is read", () => {
  const storage = memoryStorage();
  setNativePushTurnedOff(storage, true);
  markNativePushRegistered(storage, alice, 1);
  storage.setItem("louez:native-push:synced:s1", `1:${TOKEN}`);
  storage.setItem("other", "kept");
  assert.equal(isNativePushTurnedOff(storage), true);
  // What a sign-out removes from the server, without asking the phone.
  assert.equal(registeredInstallationId(storage), alice.installationId);
  forgetNativePushRecords(storage);
  assert.equal(isNativePushTurnedOff(storage), false);
  assert.equal(registeredInstallationId(storage), null);
  assert.equal(storage.getItem("louez:native-push:synced:s1"), null);
  assert.equal(shouldRegisterNativePush(storage, alice, 2), true);
  assert.equal(storage.getItem("other"), "kept");
});

test("a failed sign-out keeps the phone's choices, and forgets only what the server removed", () => {
  const storage = memoryStorage();
  setNativePushTurnedOff(storage, true);
  markNativePushRevocationPending(storage, alice.installationId);
  settleNativePushRecords(storage, { signedOut: false, removedOnServer: false });
  assert.equal(isNativePushTurnedOff(storage), true, "turned off stays off");
  assert.equal(pendingNativePushRevocation(storage), alice.installationId, "still to remove");

  settleNativePushRecords(storage, { signedOut: false, removedOnServer: true });
  assert.equal(isNativePushTurnedOff(storage), true, "turned off stays off");
  assert.equal(pendingNativePushRevocation(storage), null, "the server removed it");

  const on = memoryStorage();
  markNativePushRegistered(on, alice, 1);
  settleNativePushRecords(on, { signedOut: false, removedOnServer: false });
  assert.equal(registeredInstallationId(on), alice.installationId, "nothing changed on the server");
  settleNativePushRecords(on, { signedOut: false, removedOnServer: true });
  // Still signed in with notifications on: the next start registers it again.
  assert.equal(shouldRegisterNativePush(on, alice, 2), true);
  assert.equal(isNativePushTurnedOff(on), false);
});

test("a sign-out that went through forgets it all", () => {
  const storage = memoryStorage();
  setNativePushTurnedOff(storage, true);
  markNativePushRegistered(storage, alice, 1);
  settleNativePushRecords(storage, { signedOut: true, removedOnServer: false });
  assert.equal(isNativePushTurnedOff(storage), false);
  assert.equal(registeredInstallationId(storage), null);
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
