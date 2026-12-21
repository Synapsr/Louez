import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NotificationTaps, readPermission } from "./push-rules";

describe("readPermission", () => {
  it("reads the system's answer", () => {
    assert.equal(readPermission({ status: "granted", canAskAgain: false }), "granted");
    assert.equal(readPermission({ status: "denied", canAskAgain: false }), "denied");
    assert.equal(readPermission({ status: "undetermined", canAskAgain: true }), "undetermined");
  });

  it("keeps a permission Android 13 says denied before any prompt askable", () => {
    assert.equal(readPermission({ status: "denied", canAskAgain: true }), "undetermined");
  });

  it("reads a permission turned off after it was granted as denied", () => {
    assert.equal(readPermission({ status: "denied", canAskAgain: true }, true), "denied");
    assert.equal(readPermission({ status: "denied", canAskAgain: false }, true), "denied");
    assert.equal(readPermission({ status: "granted", canAskAgain: true }, true), "granted");
    assert.equal(
      readPermission({ status: "undetermined", canAskAgain: true }, true),
      "undetermined",
    );
  });
});

describe("NotificationTaps", () => {
  const DEFAULT = "expo.modules.notifications.actions.DEFAULT";

  it("opens a tapped notification once", () => {
    const taps = new NotificationTaps(DEFAULT);
    assert.equal(taps.take({ actionIdentifier: DEFAULT, notificationId: "n1" }), true);
    // The tap that launched the app, reported again as the last response.
    assert.equal(taps.take({ actionIdentifier: DEFAULT, notificationId: "n1" }), false);
    assert.equal(taps.take({ actionIdentifier: DEFAULT, notificationId: "n2" }), true);
  });

  it("leaves a notification's own buttons alone", () => {
    const taps = new NotificationTaps(DEFAULT);
    assert.equal(taps.take({ actionIdentifier: "reply", notificationId: "n1" }), false);
    assert.equal(taps.take({ actionIdentifier: DEFAULT, notificationId: "n1" }), true);
  });
});
