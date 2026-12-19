import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fakeTimers } from "../test-timers";
import { FileCleanup } from "./file-cleanup";

function setup() {
  const timers = fakeTimers();
  const removed: string[] = [];
  let active = true;
  const cleanup = new FileCleanup<string>({
    remove: (item) => void removed.push(item),
    isAppActive: () => active,
    setTimer: (run, ms) => timers.set(run, ms),
    delayMs: 1000,
  });
  return { cleanup, removed, timers, setActive: (value: boolean) => (active = value) };
}

describe("FileCleanup", () => {
  it("deletes a file nothing reads any more at once", () => {
    const { cleanup, removed } = setup();
    cleanup.now("a");
    assert.deepEqual(removed, ["a"]);
  });

  it("keeps a file a viewer may read until the app is back or another file opens", () => {
    const { cleanup, removed } = setup();
    cleanup.later("a");
    cleanup.later("b");
    assert.deepEqual(removed, []);
    cleanup.flush();
    assert.deepEqual(removed, ["a", "b"]);
    assert.equal(cleanup.size, 0);
    cleanup.flush();
    assert.deepEqual(removed, ["a", "b"]);
  });

  it("deletes it after the time limit, reached with the app in front", () => {
    const { cleanup, removed, timers, setActive } = setup();
    cleanup.later("a");
    setActive(false);
    timers.advance(1000);
    assert.deepEqual(removed, []);
    timers.advance(5000);
    assert.deepEqual(removed, []);
    setActive(true);
    timers.advance(1000);
    assert.deepEqual(removed, ["a"]);
    assert.equal(timers.pending(), 0);
  });

  it("deletes each file once, and survives a file already gone", () => {
    const timers = fakeTimers();
    let calls = 0;
    const cleanup = new FileCleanup<string>({
      remove: () => {
        calls++;
        throw new Error("gone");
      },
      isAppActive: () => true,
      setTimer: (run, ms) => timers.set(run, ms),
      delayMs: 10,
    });
    cleanup.later("a");
    cleanup.flush();
    timers.advance(100);
    assert.equal(calls, 1);
  });
});
