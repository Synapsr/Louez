import assert from "node:assert/strict";
import { test } from "node:test";

import type { HapticStyle } from "@/lib/native/protocol";

import { HAPTIC_SPACING_MS, HapticPace } from "./haptic-pace";

/** The gate of the app builds already installed: one haptic per 80 ms, whatever its kind. */
const installedAppGate = () => {
  let lastAt = Number.NEGATIVE_INFINITY;
  return (at: number) => {
    if (at - lastAt < 80) return false;
    lastAt = at;
    return true;
  };
};

/** What an installed app plays of haptics asked for at these times. */
const played = (asks: Array<[number, HapticStyle]>) => {
  const pace = new HapticPace();
  const gate = installedAppGate();
  return asks.flatMap(([now, style]) => {
    const wait = pace.wait(style, now);
    return wait !== null && gate(now + wait) ? [style] : [];
  });
};

test("a first haptic is sent at once", () => {
  assert.equal(new HapticPace().wait("selection", 1000), 0);
});

test("two switches tapped 55 ms apart both tick, even in an app build already installed", () => {
  assert.deepEqual(
    played([
      [1000, "selection"],
      [1055, "selection"],
    ]),
    ["selection", "selection"],
  );
});

test("the success toast right after the primary button's tick still plays", () => {
  const pace = new HapticPace();
  assert.equal(pace.wait("light", 1000), 0);
  assert.equal(pace.wait("success", 1001), HAPTIC_SPACING_MS - 1);
  assert.deepEqual(
    played([
      [1000, "light"],
      [1001, "success"],
    ]),
    ["light", "success"],
  );
});

test("a burst of ticks is cut short, but its outcome still plays", () => {
  assert.deepEqual(
    played([
      [1000, "selection"],
      [1001, "selection"],
      [1002, "selection"],
      [1003, "selection"],
      [1004, "error"],
    ]),
    ["selection", "selection", "error"],
  );
});

test("haptics at a human pace are never held", () => {
  const pace = new HapticPace();
  assert.equal(pace.wait("selection", 1000), 0);
  assert.equal(pace.wait("selection", 1000 + HAPTIC_SPACING_MS), 0);
  assert.equal(pace.wait("success", 1500), 0);
});
