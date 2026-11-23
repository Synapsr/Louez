import assert from "node:assert/strict";
import test from "node:test";

import {
  hasIdleLife,
  isCalmSize,
  nextBlinkDelay,
  nextGlance,
  nextGlanceDelay,
  toSvgIdPrefix,
} from "./util.mascot-motion";

const sequence = (...values: number[]) => {
  let index = 0;
  return () => values[index++] ?? 0;
};

test("icon sizes up to 28 px are calm", () => {
  assert.equal(isCalmSize(20), true);
  assert.equal(isCalmSize(28), true);
  assert.equal(isCalmSize(32), false);
});

test("closed-eye moods never blink, a calm mascot at rest stays still", () => {
  assert.equal(hasIdleLife("sleep", false), false);
  assert.equal(hasIdleLife("empty", false), false);
  assert.equal(hasIdleLife("idle", true), false);
  assert.equal(hasIdleLife("idle", false), true);
  assert.equal(hasIdleLife("think", true), true);
});

test("blinks come every 2.4 to 6 s, sometimes doubled", () => {
  assert.equal(nextBlinkDelay(sequence(0.1)), 0.28);
  assert.equal(nextBlinkDelay(sequence(0.5, 0)), 2.4);
  assert.ok(Math.abs(nextBlinkDelay(sequence(0.5, 1)) - 6) < 1e-9);
});

test("glances look ahead half the time, else stay inside the screen", () => {
  assert.deepEqual(nextGlance(sequence(0.2)), [0, 0]);
  assert.deepEqual(nextGlance(sequence(0.7, 1, 0)), [4, -2.5]);
  assert.equal(nextGlanceDelay(sequence(0)), 1.5);
});

test("React ids become safe svg id prefixes", () => {
  assert.equal(toSvgIdPrefix("«r1»"), "mascot-r1");
  assert.equal(toSvgIdPrefix(":r2:"), "mascot-r2");
  assert.equal(toSvgIdPrefix("_r_3_"), "mascot-_r_3_");
});
