import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DocumentScope,
  FILE_FLOW_WINDOW_MS,
  HAPTICS_BURST,
  HAPTICS_INTERVAL_MS,
  HAPTICS_TOTAL_BURST,
  RequestLimits,
  TOUCH_WINDOW_MS,
  TouchClock,
  touchAllows,
} from "./request-gate";

function clock() {
  let now = 1_000_000;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("touchAllows", () => {
  const gated = [
    "share",
    "browser.open",
    "browser.authSession",
    "push.requestPermission",
    "app.openSettings",
    "file.open",
    "print",
  ] as const;

  it("refuses what acts for the person without a real touch on the WebView", () => {
    const time = clock();
    const touches = new TouchClock(time.now);
    for (const type of gated) {
      assert.equal(touchAllows(type, touches, { now: time.now(), assisted: false }), false, type);
    }
  });

  it("allows it for a few seconds after a touch", () => {
    const time = clock();
    const touches = new TouchClock(time.now);
    touches.touched();
    time.advance(TOUCH_WINDOW_MS);
    for (const type of gated) {
      assert.equal(touchAllows(type, touches, { now: time.now(), assisted: false }), true, type);
    }
    time.advance(1);
    assert.equal(touchAllows("share", touches, { now: time.now(), assisted: false }), false);
  });

  it("never gates the other requests", () => {
    const time = clock();
    const touches = new TouchClock(time.now);
    for (const type of [
      "haptics",
      "push.getStatus",
      "file.chunk.start",
      "file.chunk.append",
    ] as const) {
      assert.equal(touchAllows(type, touches, { now: time.now(), assisted: false }), true, type);
    }
  });

  it("gives a file transfer started right after a touch time to arrive", () => {
    const time = clock();
    const touches = new TouchClock(time.now);
    const file = { startedAt: time.now(), afterTouch: true };
    time.advance(FILE_FLOW_WINDOW_MS);
    assert.equal(
      touchAllows("file.open", touches, { now: time.now(), assisted: false, file }),
      true,
    );
    assert.equal(
      touchAllows("file.open", touches, {
        now: time.now() + 1,
        assisted: false,
        file,
      }),
      false,
    );
    assert.equal(
      touchAllows("file.open", touches, {
        now: time.now(),
        assisted: false,
        file: { ...file, afterTouch: false },
      }),
      false,
    );
    // Only for showing that file: a share still needs its own touch.
    assert.equal(touchAllows("share", touches, { now: time.now(), assisted: false, file }), false);
  });

  it("leaves the check to the page while a screen reader drives it", () => {
    const time = clock();
    const touches = new TouchClock(time.now);
    assert.equal(touchAllows("share", touches, { now: time.now(), assisted: true }), true);
  });
});

describe("DocumentScope", () => {
  it("voids what the previous document started", () => {
    const scope = new DocumentScope();
    const first = scope.current();
    assert.equal(first(), true);
    assert.equal(first(), true);
    scope.next();
    assert.equal(first(), false);
    const second = scope.current();
    assert.equal(second(), true);
    scope.next();
    assert.equal(second(), false);
  });

  it("forgets the touches seen on the previous document", () => {
    const time = clock();
    const scope = new DocumentScope(time.now);
    scope.touched();
    assert.equal(touchAllows("share", scope.touches, { now: time.now(), assisted: false }), true);
    scope.next();
    assert.equal(touchAllows("share", scope.touches, { now: time.now(), assisted: false }), false);
    // The WebView keeps it: a tapped link's redirects follow from it.
    assert.equal(scope.viewTouches.recent(), true);
    scope.touched();
    assert.equal(touchAllows("share", scope.touches, { now: time.now(), assisted: false }), true);
    time.advance(TOUCH_WINDOW_MS + 1);
    assert.equal(scope.viewTouches.recent(), false);
  });
});

describe("RequestLimits", () => {
  it("lets one sheet or dialog show at a time", () => {
    const limits = new RequestLimits();
    const release = limits.openModal();
    assert.ok(release);
    assert.equal(limits.openModal(), null);
    release();
    release();
    const next = limits.openModal();
    assert.ok(next);
    assert.equal(limits.openModal(), null);
  });

  it("plays haptics at a human pace", () => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    for (let index = 0; index < HAPTICS_BURST; index++) {
      assert.equal(limits.haptic("selection"), true);
    }
    assert.equal(limits.haptic("selection"), false);
    time.advance(HAPTICS_INTERVAL_MS - 1);
    assert.equal(limits.haptic("light"), false);
    time.advance(1);
    assert.equal(limits.haptic("light"), true);
    assert.equal(limits.haptic("light"), false);
  });

  it("caps a page that plays haptics without end", () => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    let played = 0;
    // Every 10 ms for a second.
    for (let index = 0; index < 100; index++) {
      if (limits.haptic("selection")) played++;
      time.advance(10);
    }
    assert.ok(played <= HAPTICS_BURST + 1000 / HAPTICS_INTERVAL_MS, `${played} haptics`);
  });

  it("plays two taps on two controls 55 ms apart", () => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    assert.equal(limits.haptic("selection"), true);
    time.advance(55);
    assert.equal(limits.haptic("selection"), true);
  });

  it("plays the outcome of a tap right after its tick", () => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    assert.equal(limits.haptic("light"), true);
    assert.equal(limits.haptic("success"), true);
  });

  it("plays the outcome after two quick ticks, and no more at once", () => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    // A page used up its taps' pace…
    while (limits.haptic("light"));
    // …the success its mutation ends with still plays, at once…
    assert.equal(limits.haptic("success"), true);
    // …and nothing more, of any kind, until the pace allows it.
    assert.equal(limits.haptic("error"), false);
    assert.equal(limits.haptic("selection"), false);
  });

  /** How many of `count` haptics, ticks and outcomes in turn every `every` ms, play. */
  const mixed = (count: number, every: number) => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    let played = 0;
    let atOnce = 0;
    for (let index = 0; index < count; index++) {
      if (limits.haptic(index % 2 ? "success" : "selection")) played++;
      if (index === 0 || every === 0) atOnce = played;
      time.advance(every);
    }
    return { played, atOnce };
  };

  it("never lets ticks and outcomes in turn past the pace of all haptics", () => {
    // At once: two ticks and an outcome at most, never two of each.
    assert.equal(mixed(20, 0).played, HAPTICS_TOTAL_BURST);
    // Every 10 ms for a second, then for ten: one every 80 ms over all, as
    // earlier builds played (13 and 126), with the little room at once.
    const second = mixed(100, 10).played;
    const tenSeconds = mixed(1000, 10).played;
    assert.ok(second <= HAPTICS_TOTAL_BURST + 1000 / HAPTICS_INTERVAL_MS, `${second} in 1 s`);
    assert.ok(
      tenSeconds <= HAPTICS_TOTAL_BURST + 10_000 / HAPTICS_INTERVAL_MS,
      `${tenSeconds} in 10 s`,
    );
    assert.ok(tenSeconds < 130, `${tenSeconds} in 10 s`);
  });

  it("refuses a haptic without using the room of the other kind", () => {
    const time = clock();
    const limits = new RequestLimits(time.now);
    assert.equal(limits.haptic("selection"), true);
    assert.equal(limits.haptic("selection"), true);
    // Refused by the taps' pace: the pace of all keeps its room for the outcome.
    assert.equal(limits.haptic("selection"), false);
    assert.equal(limits.haptic("selection"), false);
    assert.equal(limits.haptic("success"), true);
  });
});
