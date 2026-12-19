import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { NativeTabId } from "./bridge/protocol";
import { fakeTimers } from "./test-timers";
import { TabWarmup } from "./warmup";

function setup() {
  const timers = fakeTimers();
  const warmed: NativeTabId[] = [];
  const warmup = new TabWarmup({
    initialDelayMs: 500,
    staggerDelayMs: 300,
    maxWaitPerTabMs: 4000,
    onWarmTab: (tab) => warmed.push(tab),
    timers,
  });
  return { timers, warmed, warmup };
}

describe("TabWarmup", () => {
  it("waits until eligible, then warms one tab at a time", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("home");
    warmup.markLoaded("home");
    timers.advance(5000);
    assert.deepEqual(warmed, []);

    warmup.setEligible(true);
    timers.advance(499);
    assert.deepEqual(warmed, []);
    timers.advance(1);
    assert.deepEqual(warmed, ["reservations"]);

    timers.advance(1000);
    assert.deepEqual(warmed, ["reservations"]);
    warmup.markLoaded("reservations");
    timers.advance(300);
    assert.deepEqual(warmed, ["reservations", "customers"]);

    // A tab that never finishes is given up.
    timers.advance(4000 + 300);
    assert.deepEqual(warmed, ["reservations", "customers", "menu"]);
    warmup.markLoaded("menu");
    timers.advance(10_000);
    assert.equal(timers.pending(), 0);
  });

  it("skips tabs the user already opened", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("reservations");
    warmup.markWarmed("home");
    warmup.markLoaded("home");
    warmup.setEligible(true);
    timers.advance(500);
    assert.deepEqual(warmed, ["customers"]);
  });

  it("pauses when the app leaves the foreground or goes offline", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("home");
    warmup.markLoaded("home");
    warmup.setEligible(true);
    timers.advance(400);
    warmup.setEligible(false);
    timers.advance(10_000);
    assert.deepEqual(warmed, []);
    warmup.setEligible(true);
    timers.advance(500);
    assert.deepEqual(warmed, ["reservations"]);
  });

  it("starts over after a reset", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("home");
    warmup.markLoaded("home");
    warmup.setEligible(true);
    timers.advance(500);
    warmup.reset();
    timers.advance(10_000);
    assert.deepEqual(warmed, ["reservations"]);
    warmup.markWarmed("menu");
    warmup.markLoaded("menu");
    warmup.setEligible(true);
    timers.advance(500);
    assert.deepEqual(warmed, ["reservations", "home"]);
  });

  it("waits for a page that really loaded: a failed first page warms nothing", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("home");
    // The first page failed (offline): the splash hid on the error view.
    warmup.setEligible(true);
    timers.advance(10_000);
    assert.deepEqual(warmed, []);
    // Retried and loaded.
    warmup.markLoaded("home");
    timers.advance(499);
    assert.deepEqual(warmed, []);
    timers.advance(1);
    assert.deepEqual(warmed, ["reservations"]);
  });

  it("pauses while a page failed, and resumes once a page loads again", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("home");
    warmup.markLoaded("home");
    warmup.setEligible(true);
    timers.advance(500);
    assert.deepEqual(warmed, ["reservations"]);
    // The warming tab fails (the server went down): nothing else warms.
    warmup.markFailed("reservations");
    warmup.markFailed("home");
    timers.advance(10_000);
    assert.deepEqual(warmed, ["reservations"]);
    // Retried and loaded.
    warmup.markLoaded("home");
    timers.advance(300);
    assert.deepEqual(warmed, ["reservations", "customers"]);
  });

  it("lets a tab still warming finish after another tab failed", () => {
    const { timers, warmed, warmup } = setup();
    warmup.markWarmed("home");
    warmup.markLoaded("home");
    warmup.setEligible(true);
    timers.advance(500);
    warmup.markFailed("home");
    warmup.markLoaded("reservations");
    timers.advance(300);
    assert.deepEqual(warmed, ["reservations", "customers"]);
  });
});
