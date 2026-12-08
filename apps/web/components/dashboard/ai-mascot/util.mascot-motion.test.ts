import assert from "node:assert/strict";
import test from "node:test";

import { isEngaged, isWorkingState, shownState } from "./util.mascot-motion";

test("working states and hover move the light, rest does not", () => {
  for (const state of ["listen", "think", "speak", "happy", "oops"] as const) {
    assert.equal(isWorkingState(state), true);
  }
  for (const state of ["idle", "tired", "sleep", "empty"] as const) {
    assert.equal(isWorkingState(state), false);
    assert.equal(isEngaged(state, false), false);
    assert.equal(isEngaged(state, true), true);
  }
});

test("a hovered orb at rest listens; other states keep theirs", () => {
  assert.equal(shownState("idle", true), "listen");
  assert.equal(shownState("idle", false), "idle");
  assert.equal(shownState("think", true), "think");
});
