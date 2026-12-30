import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";

// The tracker records no canvas, whatever the surface: a snapshot reads a canvas's pixels back
// on the main thread, and the canvases on screen are skies, maps and signatures.

const built: Record<string, unknown>[] = [];

class FakeTracker {
  constructor(options: Record<string, unknown>) {
    built.push(options);
  }
}

mock.module("@openreplay/tracker", { defaultExport: FakeTracker });

let createOpenReplayTracker: typeof import("./create-tracker").createOpenReplayTracker;

before(async () => {
  ({ createOpenReplayTracker } = await import("./create-tracker"));
});

beforeEach(() => {
  built.length = 0;
});

test("the tracker of every privacy profile is built without canvas recording", async () => {
  for (const privacyProfile of ["dashboard", "storefront"] as const) {
    built.length = 0;
    const tracker = await createOpenReplayTracker("project-key", privacyProfile);
    assert.ok(tracker instanceof FakeTracker);
    assert.equal(built.length, 1);
    assert.deepEqual(built[0]?.canvas, { disableCanvas: true }, privacyProfile);
  }
});

test("it keeps recording into the app's ingest proxy, under the profile's masking", async () => {
  await createOpenReplayTracker("project-key", "storefront");
  assert.equal(built[0]?.projectKey, "project-key");
  assert.equal(built[0]?.ingestPoint, `${window.location.origin}/api/openreplay`);
  assert.equal(built[0]?.privateMode, true);
  assert.equal(built[0]?.respectDoNotTrack, true);
});
