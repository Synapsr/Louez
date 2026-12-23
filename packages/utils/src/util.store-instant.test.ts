import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildStoreDate,
  getUpcomingClosures,
  isWithinBusinessHours,
  toCalendarDay,
} from "./business-hours";
import {
  addStoreDays,
  shiftStoreDays,
  shiftStoreMonths,
  toStoreDate,
  toStoreDateTime,
  toStoreInstant,
  toStoreTime,
} from "./util.store-instant";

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
  assert.equal(toStoreInstant("2026-08-15", LOS_ANGELES).toISOString(), "2026-08-15T07:00:00.000Z");
  // The day the clocks move forward in Los Angeles: midnight comes before the change.
  assert.equal(toStoreInstant("2026-03-08", LOS_ANGELES).toISOString(), "2026-03-08T08:00:00.000Z");
});

test("a date with an offset, or an instant, is taken as it is", () => {
  for (const value of ["2026-08-15T05:00:00Z", "2026-08-15T07:00:00+02:00", EVENING]) {
    assert.equal(toStoreInstant(value, LOS_ANGELES).getTime(), EVENING.getTime());
  }
});

test("a day whose midnight a clock change skips starts when the gap ends", () => {
  // America/Santiago goes from 00:00 to 01:00 on 6 September 2026.
  const start = toStoreInstant("2026-09-06", "America/Santiago");
  assert.equal(start.toISOString(), "2026-09-06T04:00:00.000Z");
  assert.equal(toStoreDateTime(start, "America/Santiago"), "2026-09-06 01:00");
});

test("a time a clock change skips is moved on, one it repeats is the first of the two", () => {
  const read = (value: string) => toStoreInstant(value, "Europe/Paris").toISOString();
  assert.equal(read("2026-03-29T02:30"), "2026-03-29T01:30:00.000Z"); // reads 03:30
  assert.equal(read("2026-10-25T02:30"), "2026-10-25T00:30:00.000Z");
});

test("a text that is no date gives an invalid date, whatever the runtime makes of it", () => {
  for (const value of [
    "2027-02-30",
    "2027-02-30T09:00",
    "2027-02-30T09:00:00Z",
    "2027-02-30T09:00:00+02:00",
    "2027-02-28T25:00",
    "2027-02-28T25:00Z",
    "tomorrow",
    "1",
    "",
  ]) {
    assert.ok(Number.isNaN(toStoreInstant(value, "Europe/Paris").getTime()), value);
  }
});

test("an instant is written as the store's clock reads it", () => {
  assert.equal(toStoreDate(EVENING, LOS_ANGELES), "2026-08-14");
  assert.equal(toStoreTime(EVENING, LOS_ANGELES), "22:00");
  assert.equal(toStoreDateTime(EVENING, LOS_ANGELES), "2026-08-14 22:00");
  assert.equal(toStoreDateTime(EVENING, "Europe/Paris"), "2026-08-15 07:00");
  assert.equal(toStoreDateTime(EVENING, undefined), "2026-08-15 05:00");
});

test("the store's clock is read whatever the runtime's own clock changes", (t) => {
  // 02:30 in Tokyo on 8 March 2026, a time New York skips that day.
  const at = new Date("2026-03-07T17:30:00Z");
  const zone = process.env.TZ;
  t.after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  const closed = { isOpen: false, ranges: [] };
  const sundayNight = {
    enabled: true,
    schedule: {
      0: { isOpen: true, ranges: [{ openTime: "02:00", closeTime: "03:00" }] },
      1: closed,
      2: closed,
      3: closed,
      4: closed,
      5: closed,
      6: closed,
    },
    closurePeriods: [],
  };

  for (const runtime of ["UTC", "America/New_York", "Asia/Tokyo"]) {
    process.env.TZ = runtime;
    assert.equal(toStoreDateTime(at, "Asia/Tokyo"), "2026-03-08 02:30", runtime);
    const day = toCalendarDay(at, "Asia/Tokyo");
    assert.equal(buildStoreDate(day, "02:30", "Asia/Tokyo").getTime(), at.getTime(), runtime);
    assert.equal(isWithinBusinessHours(at, sundayNight, "Asia/Tokyo").valid, true, runtime);
  }
});

test("days are counted on the store's calendar, across a clock change", () => {
  const late = new Date("2026-11-10T23:30:00.000Z"); // already the 11th in Paris
  assert.equal(addStoreDays(late, 7, "Europe/Paris").toISOString(), "2026-11-17T23:00:00.000Z");
  assert.equal(addStoreDays(late, -1, "Europe/Paris").toISOString(), "2026-11-09T23:00:00.000Z");

  // 5 September 2026 is the last day before Santiago skips a midnight.
  const eve = new Date("2026-09-05T16:00:00Z");
  assert.equal(addStoreDays(eve, 1, "America/Santiago").toISOString(), "2026-09-06T04:00:00.000Z");
  assert.equal(addStoreDays(eve, 2, "America/Santiago").toISOString(), "2026-09-07T03:00:00.000Z");
});

test("shifting by days or months keeps the store's time of day", () => {
  // 14:00 in Paris on 1 November (UTC+1) is 14:00 on 2 October (UTC+2), 30 days earlier.
  const afternoon = new Date("2026-11-01T13:00:00.000Z");
  assert.equal(
    shiftStoreDays(afternoon, -30, "Europe/Paris").toISOString(),
    "2026-10-02T12:00:00.000Z",
  );
  assert.equal(
    shiftStoreMonths(afternoon, -1, "Europe/Paris").toISOString(),
    "2026-10-01T12:00:00.000Z",
  );
  // The 31st becomes the last day of a shorter month.
  assert.equal(
    shiftStoreMonths(new Date("2026-03-31T10:00:00Z"), -1, "Europe/Paris").toISOString(),
    "2026-02-28T11:00:00.000Z",
  );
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
