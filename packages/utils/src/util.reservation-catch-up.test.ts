import assert from "node:assert/strict";
import test from "node:test";

import { isReservationCatchUp } from "./util.reservation-catch-up";

const END = new Date("2026-06-01T10:00:00Z");

test("a return a few days late still follows the store's rules", () => {
  assert.equal(isReservationCatchUp(END, new Date("2026-05-20T10:00:00Z")), false);
  assert.equal(isReservationCatchUp(END, new Date("2026-06-08T09:59:59Z")), false);
});

test("seven days after its end, it is a catch-up", () => {
  assert.equal(isReservationCatchUp(END, new Date("2026-06-08T10:00:00Z")), true);
  assert.equal(isReservationCatchUp(END, new Date("2026-12-22T08:00:00Z")), true);
});
