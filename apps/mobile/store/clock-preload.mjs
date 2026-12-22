/**
 * Preloaded into every process of the web dev server (`NODE_OPTIONS=--import`,
 * see server.mjs): shifts `Date` so that the server's "now" is the moment a
 * capture shows, 9:41 on the store's own clock (capture.mjs sets it before
 * each store). Time keeps flowing from there; nothing else is faked.
 *
 * The moment comes from a small JSON file, `{ target, setAt }` in epoch
 * milliseconds, read again whenever it changes: the dev server's processes
 * all follow it without a restart. No file: the real time.
 */
import { readFileSync, statSync } from "node:fs";

const file = process.env.LOUEZ_CLOCK_FILE;

if (file && !globalThis.__louezShiftedClock) {
  const RealDate = Date;
  let offset = 0;
  let seen = -1;

  const refresh = () => {
    try {
      const { mtimeMs } = statSync(file);
      if (mtimeMs === seen) return;
      seen = mtimeMs;
      const { target, setAt } = JSON.parse(readFileSync(file, "utf8"));
      offset = Number.isFinite(target) && Number.isFinite(setAt) ? target - setAt : 0;
    } catch {
      offset = 0;
    }
  };
  refresh();
  setInterval(refresh, 150).unref();

  const now = () => RealDate.now() + offset;

  // A function, not a class: `Date()` without `new` must still answer a string.
  function ShiftedDate(...args) {
    if (!new.target) return new RealDate(now()).toString();
    const date = args.length === 0 ? new RealDate(now()) : new RealDate(...args);
    Object.setPrototypeOf(date, new.target.prototype);
    return date;
  }
  ShiftedDate.prototype = RealDate.prototype;
  ShiftedDate.now = now;
  ShiftedDate.parse = RealDate.parse;
  ShiftedDate.UTC = RealDate.UTC;
  Object.setPrototypeOf(ShiftedDate, RealDate);
  Object.defineProperty(RealDate.prototype, "constructor", {
    value: ShiftedDate,
    writable: true,
    configurable: true,
  });

  globalThis.Date = ShiftedDate;
  globalThis.__louezShiftedClock = true;
}
