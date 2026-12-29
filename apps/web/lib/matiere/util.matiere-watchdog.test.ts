import assert from "node:assert/strict";
import { test } from "node:test";

import { createFrameWatchdog, MATIERE_FRAME_BUDGET } from "./util.matiere-watchdog";

// A sky's start keeps within one budget; its frames may come late now and then, but three late
// among its last ten stop it.

test("a start within its budget passes, one past it does not", () => {
  const watchdog = createFrameWatchdog();
  assert.equal(watchdog.start(MATIERE_FRAME_BUDGET.startMs), true);
  assert.equal(watchdog.start(MATIERE_FRAME_BUDGET.startMs + 1), false);
});

test("three late frames among the last ten stop the sky", () => {
  const watchdog = createFrameWatchdog();
  const late = MATIERE_FRAME_BUDGET.slowFrameMs + 1;
  assert.equal(watchdog.frame(late), true);
  assert.equal(watchdog.frame(16), true);
  assert.equal(watchdog.frame(late), true);
  assert.equal(watchdog.frame(late), false);
});

test("late frames further back than the last ten are forgotten", () => {
  const watchdog = createFrameWatchdog();
  const late = MATIERE_FRAME_BUDGET.slowFrameMs + 1;
  watchdog.frame(late);
  watchdog.frame(late);
  for (let frame = 0; frame < MATIERE_FRAME_BUDGET.recentFrames; frame += 1) {
    assert.equal(watchdog.frame(16), true);
  }
  assert.equal(watchdog.frame(late), true);
  assert.equal(watchdog.frame(late), true);
});
