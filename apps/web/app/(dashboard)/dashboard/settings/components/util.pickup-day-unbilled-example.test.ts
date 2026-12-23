import assert from "node:assert/strict";
import { test } from "node:test";

import { pickupDayUnbilledExampleTime } from "./util.pickup-day-unbilled-example";

test("the example picks up an hour after the cutoff", () => {
  assert.equal(pickupDayUnbilledExampleTime("16:00"), "17:00");
  assert.equal(pickupDayUnbilledExampleTime("00:00"), "01:00");
  assert.equal(pickupDayUnbilledExampleTime("18:45"), "19:45");
  assert.equal(pickupDayUnbilledExampleTime("22:59"), "23:59");
});

test("from 23:00 the example stays on Friday evening, never past the cutoff", () => {
  assert.equal(pickupDayUnbilledExampleTime("23:00"), "23:30");
  assert.equal(pickupDayUnbilledExampleTime("23:29"), "23:30");
  assert.equal(pickupDayUnbilledExampleTime("23:30"), "23:30");
  assert.equal(pickupDayUnbilledExampleTime("23:45"), "23:45");
  assert.equal(pickupDayUnbilledExampleTime("23:59"), "23:59");
});

test("a time not typed in full gives no example", () => {
  assert.equal(pickupDayUnbilledExampleTime(""), null);
  assert.equal(pickupDayUnbilledExampleTime("9:00"), null);
  assert.equal(pickupDayUnbilledExampleTime("24:00"), null);
});
