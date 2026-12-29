import assert from "node:assert/strict";
import { test } from "node:test";

import { createSkySlots, type SkySlot } from "./util.matiere-slots";

// The page's skies hold a few WebGL contexts at most: making room for a new one frees an idle
// sky first, then the one that drew longest ago.

const createSky = (name: string, evicted: string[], active = true): { slot: SkySlot } => ({
  slot: {
    isActive: () => active,
    evict: () => evicted.push(name),
  },
});

test("under the cap, nothing is freed", () => {
  const evicted: string[] = [];
  const slots = createSkySlots(2);
  slots.makeRoom();
  slots.hold(createSky("a", evicted).slot);
  slots.makeRoom();
  assert.deepEqual(evicted, []);
});

test("an idle sky is freed before one that moves, even one that drew longer ago", () => {
  const evicted: string[] = [];
  const slots = createSkySlots(2);
  const a = createSky("a", evicted);
  const b = createSky("b", evicted, false);
  slots.hold(a.slot);
  slots.hold(b.slot);
  slots.makeRoom();
  assert.deepEqual(evicted, ["b"]);
});

test("all moving, the one that drew longest ago is freed; drawing again keeps a sky", () => {
  const evicted: string[] = [];
  const slots = createSkySlots(2);
  const a = createSky("a", evicted);
  const b = createSky("b", evicted);
  slots.hold(a.slot);
  slots.hold(b.slot);
  // a draws again: b drew longest ago.
  slots.hold(a.slot);
  slots.makeRoom();
  assert.deepEqual(evicted, ["b"]);
});

test("a released sky frees its place without being evicted", () => {
  const evicted: string[] = [];
  const slots = createSkySlots(1);
  const a = createSky("a", evicted);
  slots.hold(a.slot);
  slots.release(a.slot);
  slots.makeRoom();
  assert.deepEqual(evicted, []);
});
