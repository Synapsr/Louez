import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { getMinStartDate } from "./duration";

afterEach(() => mock.timers.reset());

const at = (now: string) => mock.timers.enable({ apis: ["Date"], now: new Date(now) });

test("the first day a visitor may pick is the store's, whatever the visitor's own", () => {
  // 21:00 in Los Angeles, already the next day in Paris and in UTC.
  at("2030-06-04T04:00:00Z");
  assert.deepEqual(getMinStartDate(0, "America/Los_Angeles"), new Date(2030, 5, 3));
  assert.deepEqual(getMinStartDate(0, "Europe/Paris"), new Date(2030, 5, 4));
  assert.deepEqual(getMinStartDate(0, "Pacific/Auckland"), new Date(2030, 5, 4));
});

test("an advance notice crosses to the next day at the store's midnight", () => {
  at("2030-06-04T04:00:00Z");
  assert.deepEqual(getMinStartDate(2 * 60, "America/Los_Angeles"), new Date(2030, 5, 3));
  assert.deepEqual(getMinStartDate(4 * 60, "America/Los_Angeles"), new Date(2030, 5, 4));
});
