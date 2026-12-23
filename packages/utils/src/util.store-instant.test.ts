import assert from "node:assert/strict";
import { test } from "node:test";

import { buildStoreDate, getUpcomingClosures, toCalendarDay } from "./business-hours";
import { toStoreDate, toStoreDateTime, toStoreInstant, toStoreTime } from "./util.store-instant";

const LOS_ANGELES = "America/Los_Angeles";
// 14 August 2026 at 22:00 in Los Angeles, already the 15th in UTC and in Paris.
const EVENING = new Date("2026-08-15T05:00:00Z");

test("a date without an offset is read on the store's clock", () => {
  const nine = "2026-08-15T09:00:00";
  assert.equal(toStoreInstant(nine, LOS_ANGELES).toISOString(), "2026-08-15T16:00:00.000Z");
  assert.equal(toStoreInstant(nine, "Europe/Paris").toISOString(), "2026-08-15T07:00:00.000Z");
  assert.equal(toStoreInstant(nine, null).toISOString(), "2026-08-15T09:00:00.000Z");
});

test("a date alone is its midnight at the store", () => {
  assert.equal(
    toStoreInstant("2026-08-15", LOS_ANGELES).toISOString(),
    "2026-08-15T07:00:00.000Z",
  );
  // The day the clocks move forward in Los Angeles: midnight comes before the change.
  assert.equal(
    toStoreInstant("2026-03-08", LOS_ANGELES).toISOString(),
    "2026-03-08T08:00:00.000Z",
  );
});

test("a date with an offset, or an instant, is taken as it is", () => {
  for (const value of ["2026-08-15T05:00:00Z", "2026-08-15T07:00:00+02:00", EVENING]) {
    assert.equal(toStoreInstant(value, LOS_ANGELES).getTime(), EVENING.getTime());
  }
});

test("an instant is written as the store's clock reads it", () => {
  assert.equal(toStoreDate(EVENING, LOS_ANGELES), "2026-08-14");
  assert.equal(toStoreTime(EVENING, LOS_ANGELES), "22:00");
  assert.equal(toStoreDateTime(EVENING, LOS_ANGELES), "2026-08-14 22:00");
  assert.equal(toStoreDateTime(EVENING, "Europe/Paris"), "2026-08-15 07:00");
  assert.equal(toStoreDateTime(EVENING, undefined), "2026-08-15 05:00");
});

test("a picker's day is the store's, and goes back to the same instant", () => {
  const day = toCalendarDay(EVENING, LOS_ANGELES);
  assert.deepEqual([day.getFullYear(), day.getMonth(), day.getDate()], [2026, 7, 14]);
  assert.deepEqual([day.getHours(), day.getMinutes()], [0, 0]);
  assert.equal(buildStoreDate(day, "22:00", LOS_ANGELES).getTime(), EVENING.getTime());
});

test("a closure is upcoming through its last day at the store", () => {
  const closure = { id: "c", name: "Holidays", startDate: "2026-08-10", endDate: "2026-08-14" };
  assert.deepEqual(getUpcomingClosures([closure], toStoreDate(EVENING, LOS_ANGELES)), [closure]);
  assert.deepEqual(getUpcomingClosures([closure], toStoreDate(EVENING, "Europe/Paris")), []);
});
