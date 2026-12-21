import assert from "node:assert/strict";
import { test } from "node:test";

import type { HapticStyle } from "@/lib/native/protocol";

import {
  HAPTIC_MAX_WAIT_MS,
  HAPTIC_QUEUE_SIZE,
  HAPTIC_SPACING_MS,
  HapticQueue,
  OUTCOME_MAX_WAIT_MS,
} from "./haptic-pace";

/**
 * A page's clock and timers, moved by hand. `block` freezes the page: the
 * timers due meanwhile fire only once it is free again, as on a busy main
 * thread.
 */
const page = () => {
  let now = 1000;
  let nextId = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const sent: Array<{ style: HapticStyle; at: number }> = [];
  const queue = new HapticQueue<number>({
    now: () => now,
    setTimer: (run, ms) => {
      timers.set(++nextId, { at: now + ms, run });
      return nextId;
    },
    clearTimer: (id) => timers.delete(id),
    send: (style) => sent.push({ style, at: now }),
  });
  /** Runs the timers due until `to`, each at its own time (or later, never earlier). */
  const advance = (to: number) => {
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= to)
        .sort(([, a], [, b]) => a.at - b.at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = Math.max(now, due[1].at);
      due[1].run();
    }
    now = to;
  };
  return {
    queue,
    sent,
    timers,
    at: (time: number, style: HapticStyle) => {
      advance(time);
      queue.push(style);
    },
    advance,
    /** The main thread is busy until `to`: nothing runs, then the late timers do. */
    block: (to: number) => {
      now = to;
      advance(to);
    },
  };
};

/** The gate of the app builds already installed: one haptic per 80 ms, whatever its kind. */
const installedAppPlays = (sent: Array<{ style: HapticStyle; at: number }>) => {
  let lastAt = Number.NEGATIVE_INFINITY;
  return sent.flatMap(({ style, at }) => {
    if (at - lastAt < 80) return [];
    lastAt = at;
    return [style];
  });
};

const gaps = (sent: Array<{ at: number }>) =>
  sent.slice(1).map((item, index) => item.at - (sent[index]?.at ?? 0));

test("a first haptic is sent at once", () => {
  const { at, sent } = page();
  at(1000, "selection");
  assert.deepEqual(sent, [{ style: "selection", at: 1000 }]);
});

test("two switches tapped 55 ms apart both tick, even in an app build already installed", () => {
  const { at, advance, sent } = page();
  at(1000, "selection");
  at(1055, "selection");
  advance(2000);
  assert.deepEqual(
    sent.map((item) => item.at),
    [1000, 1000 + HAPTIC_SPACING_MS],
  );
  assert.deepEqual(installedAppPlays(sent), ["selection", "selection"]);
});

test("the success toast right after the primary button's tick still plays", () => {
  const { at, advance, sent } = page();
  at(1000, "light");
  at(1001, "success");
  advance(2000);
  assert.deepEqual(installedAppPlays(sent), ["light", "success"]);
});

test("a burst of ticks is cut short, but its outcome still plays", () => {
  const { at, advance, sent } = page();
  at(1000, "selection");
  at(1001, "selection");
  at(1002, "selection");
  at(1003, "selection");
  at(1004, "error");
  advance(3000);
  assert.deepEqual(installedAppPlays(sent), ["selection", "selection", "error"]);
});

test("haptics at a human pace are never held", () => {
  const { at, sent } = page();
  at(1000, "selection");
  at(1000 + HAPTIC_SPACING_MS, "selection");
  at(1500, "success");
  assert.deepEqual(
    sent.map((item) => item.at),
    [1000, 1000 + HAPTIC_SPACING_MS, 1500],
  );
});

test("after the page froze, what waited goes in order, spaced from the real sends", () => {
  const { at, block, advance, sent } = page();
  at(1000, "light");
  at(1001, "warning");
  at(1002, "selection");
  at(1003, "success");
  // The main thread is busy for 90 ms: the queue's timer fires late.
  block(1190);
  advance(3000);
  // In the order asked, never bunched: each a full spacing after the last
  // one really sent. The tick, waiting longer than a tap's, is dropped.
  assert.deepEqual(
    sent.map((item) => item.style),
    ["light", "warning", "success"],
  );
  assert.ok(
    gaps(sent).every((gap) => gap >= HAPTIC_SPACING_MS),
    `gaps ${gaps(sent).join(", ")}`,
  );
  assert.equal(sent[1]?.at, 1190);
  assert.deepEqual(installedAppPlays(sent), ["light", "warning", "success"]);
});

test("a haptic that waited too long is dropped", () => {
  const { at, block, advance, sent } = page();
  at(1000, "light");
  at(1001, "selection");
  at(1002, "success");
  // Frozen past both waits: neither tells anything any more.
  block(1002 + Math.max(HAPTIC_MAX_WAIT_MS, OUTCOME_MAX_WAIT_MS) + 1);
  advance(5000);
  assert.deepEqual(
    sent.map((item) => item.style),
    ["light"],
  );
});

test("the queue is short: a tick makes room for an outcome, never the reverse", () => {
  const { at, advance, sent } = page();
  at(1000, "light");
  for (let index = 0; index < HAPTIC_QUEUE_SIZE; index++) at(1001, "success");
  // Full of outcomes: a tick is dropped, not queued.
  at(1001, "selection");
  advance(5000);
  assert.deepEqual(
    sent.map((item) => item.style),
    ["light", "success", "success", "success"],
  );
});

test("one timer at a time, and none left once cleared", () => {
  const { at, queue, timers, advance, sent } = page();
  at(1000, "light");
  at(1001, "selection");
  at(1002, "success");
  assert.equal(timers.size, 1);
  queue.clear();
  assert.equal(timers.size, 0);
  advance(5000);
  assert.deepEqual(
    sent.map((item) => item.style),
    ["light"],
  );
  // Cleared, it still works: the next one is sent at once.
  at(5000, "selection");
  assert.equal(sent.length, 2);
});
