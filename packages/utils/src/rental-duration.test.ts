import assert from "node:assert/strict";
import { test } from "node:test";

import { formatDurationFromMinutes, splitDurationMinutes } from "./rental-duration";

test("a duration takes the largest unit it fills whole, days at most", () => {
  assert.deepEqual(splitDurationMinutes(30), { count: 30, unit: "minute" });
  assert.deepEqual(splitDurationMinutes(90), { count: 90, unit: "minute" });
  assert.deepEqual(splitDurationMinutes(60), { count: 1, unit: "hour" });
  assert.deepEqual(splitDurationMinutes(180), { count: 3, unit: "hour" });
  assert.deepEqual(splitDurationMinutes(1500), { count: 25, unit: "hour" });
  assert.deepEqual(splitDurationMinutes(1440), { count: 1, unit: "day" });
  assert.deepEqual(splitDurationMinutes(7 * 1440), { count: 7, unit: "day" });
});

test("nothing, or less, is no minute; a part of a minute counts as one", () => {
  assert.deepEqual(splitDurationMinutes(0), { count: 0, unit: "minute" });
  assert.deepEqual(splitDurationMinutes(-30), { count: 0, unit: "minute" });
  assert.deepEqual(splitDurationMinutes(29.5), { count: 30, unit: "minute" });
});

test("the compact form the phone assistant and the API read is unchanged", () => {
  assert.equal(formatDurationFromMinutes(30), "30 min");
  assert.equal(formatDurationFromMinutes(120), "2h");
  assert.equal(formatDurationFromMinutes(1440), "1d");
  assert.equal(formatDurationFromMinutes(2880), "2d");
  assert.equal(formatDurationFromMinutes(0), "0 min");
});
