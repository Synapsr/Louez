import assert from "node:assert/strict";
import test from "node:test";

import {
  frameRateOf,
  isEngaged,
  isLiveSize,
  isWorkingState,
  paletteOf,
  shownState,
  toSvgIdPrefix,
} from "./util.mascot-motion";
import { activeOrb, claimOrb, releaseOrb } from "./util.orb-registry";

test("icon sizes stay a static SVG, larger orbs may go live", () => {
  assert.equal(isLiveSize(24), false);
  assert.equal(isLiveSize(28), true);
});

test("working states and hover wake the orb, rest does not", () => {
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

test("busy orbs are smooth, resting ones cheap", () => {
  assert.equal(frameRateOf("idle", true), 60);
  assert.equal(frameRateOf("idle", false), 24);
  assert.equal(frameRateOf("sleep", false), 15);
  assert.equal(frameRateOf("tired", false), 15);
});

test("one sky per costume, none falls back to the assistant", () => {
  assert.equal(paletteOf("none"), paletteOf("assistant"));
  assert.notEqual(paletteOf("advisor").sky, paletteOf("assistant").sky);
  assert.notEqual(paletteOf("voice").sky, paletteOf("advisor").sky);
});

test("svg id prefixes drop the characters url(#…) cannot hold", () => {
  assert.equal(toSvgIdPrefix(":r1:"), "mascot-r1");
});

test("only the orb that woke last stays live", () => {
  const first = Symbol("first");
  const second = Symbol("second");
  let firstPreempted = 0;
  claimOrb(first, () => firstPreempted++);
  assert.equal(activeOrb(), first);
  claimOrb(second, () => {});
  assert.equal(firstPreempted, 1);
  assert.equal(activeOrb(), second);
  releaseOrb(first);
  assert.equal(activeOrb(), second);
  releaseOrb(second);
  assert.equal(activeOrb(), null);
});
