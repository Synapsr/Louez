import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ANDROID_HAPTIC_MIN_SDK,
  HAPTIC_PLAN,
  type HapticEvent,
  androidHapticFor,
} from "./haptics-map";

const events = Object.keys(HAPTIC_PLAN).filter((key): key is HapticEvent => key in HAPTIC_PLAN);

describe("haptics map", () => {
  it("covers every style the page may ask for", () => {
    for (const style of [
      "selection",
      "light",
      "medium",
      "heavy",
      "success",
      "warning",
      "error",
    ] as const) {
      assert.ok(HAPTIC_PLAN[style], style);
    }
  });

  it("always ends on a constant every Android version has", () => {
    for (const event of events) {
      const list = HAPTIC_PLAN[event].android;
      const last = list[list.length - 1];
      assert.ok(last && ANDROID_HAPTIC_MIN_SDK[last] <= 24, event);
    }
  });

  it("picks the newest constant the phone has", () => {
    assert.equal(androidHapticFor("tabSelect", 35), "segment-tick");
    assert.equal(androidHapticFor("tabSelect", 33), "clock-tick");
    assert.equal(androidHapticFor("success", 30), "confirm");
    assert.equal(androidHapticFor("success", 29), "context-click");
    assert.equal(androidHapticFor("error", 26), "long-press");
    assert.equal(androidHapticFor("medium", 24), "virtual-key");
    assert.equal(androidHapticFor("pullRefresh", 35), "context-click");
    assert.equal(androidHapticFor("pullRefresh", 22), "virtual-key");
  });
});
