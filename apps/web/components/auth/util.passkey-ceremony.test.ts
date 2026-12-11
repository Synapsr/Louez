import assert from "node:assert/strict";
import { test } from "node:test";

import { SUPERSEDED, createPasskeyCeremonyQueue } from "./util.passkey-ceremony";

/** Each poll yields a macrotask; time only moves when the test lets it. */
const fakeClock = ({ moves = false } = {}) => {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      if (moves) time += ms;
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
};

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

test("a second run starts only once the first one's options are back", async () => {
  const clock = fakeClock();
  const queue = createPasskeyCeremonyQueue({ ...clock, optionsWindowMs: 10_000 });
  const first = deferred<string>();
  const order: string[] = [];
  queue.run(() => {
    order.push("first");
    return first.promise;
  });
  const second = queue.run(async () => {
    order.push("second");
    return "second";
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(order, ["first"]);
  first.resolve("first");
  assert.equal(await second.result, "second");
  assert.deepEqual(order, ["first", "second"]);
});

test("a run left waiting in the browser does not hold the next one", async () => {
  const clock = fakeClock({ moves: true });
  const queue = createPasskeyCeremonyQueue({ ...clock, optionsWindowMs: 1_000, pollMs: 50 });
  // A conditional request never settles on its own.
  queue.run(() => new Promise<never>(() => {}));
  const second = queue.run(async () => "explicit");
  assert.equal(await second.result, "explicit");
  assert.ok(clock.now() >= 1_000);
});

test("a run superseded while it waits never starts", async () => {
  const clock = fakeClock();
  const queue = createPasskeyCeremonyQueue({ ...clock, optionsWindowMs: 10_000 });
  const first = deferred<string>();
  let started = 0;
  queue.run(() => first.promise);
  const waiting = queue.run(async () => {
    started += 1;
    return "waiting";
  });
  const newest = queue.run(async () => "newest");
  first.resolve("first");
  assert.equal(await waiting.result, SUPERSEDED);
  assert.equal(await newest.result, "newest");
  assert.equal(started, 0);
});

test("cancelling a stale token leaves the newer run alone", async () => {
  const clock = fakeClock();
  const queue = createPasskeyCeremonyQueue({ ...clock, optionsWindowMs: 10_000 });
  const first = deferred<string>();
  const older = queue.run(() => first.promise);
  const newer = queue.run(async () => "newer");
  queue.cancel(older.token);
  first.resolve("first");
  assert.equal(await newer.result, "newer");
});

test("a cancelled run that is still waiting never starts", async () => {
  const clock = fakeClock();
  const queue = createPasskeyCeremonyQueue({ ...clock, optionsWindowMs: 10_000 });
  const first = deferred<string>();
  queue.run(() => first.promise);
  const second = queue.run(async () => "second");
  queue.cancel(second.token);
  first.resolve("first");
  assert.equal(await second.result, SUPERSEDED);
});
