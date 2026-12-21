import type { Timers } from "./warmup";

/** Fake timers for tests: time only moves with `advance(ms)`. */
export function fakeTimers(): Timers & { advance(ms: number): void; pending(): number } {
  let now = 0;
  let nextId = 1;
  const queue = new Map<number, { at: number; callback: () => void }>();
  return {
    set(callback, ms) {
      const id = nextId++;
      queue.set(id, { at: now + ms, callback });
      return id;
    },
    clear(handle) {
      if (typeof handle === "number") queue.delete(handle);
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        let earliest: [number, { at: number; callback: () => void }] | null = null;
        for (const entry of queue) {
          if (entry[1].at <= target && (earliest === null || entry[1].at < earliest[1].at))
            earliest = entry;
        }
        if (earliest === null) break;
        queue.delete(earliest[0]);
        now = earliest[1].at;
        earliest[1].callback();
      }
      now = target;
    },
    pending: () => queue.size,
  };
}
