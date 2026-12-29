import assert from "node:assert/strict";
import { test } from "node:test";

import type { RentalDateDraft } from "./types";
import { getDayRefusal, getExpectedField, getRentalDraftForDay } from "./use-rental-date-core";

const day = (date: number) => new Date(2030, 8, date);
const context = {
  pricingMode: "week",
  minRentalMinutes: 24 * 60,
  advanceNoticeMinutes: 0,
  intervalMinutes: 30,
  timezone: "Europe/Paris",
} as const;
const draft: RentalDateDraft = {
  startDate: day(11),
  endDate: day(18),
  startTime: "16:30",
  endTime: "18:30",
  endIsAuto: false,
  activeField: "end",
};

test("the first return click keeps pickup, then subsequent clicks select a new range", () => {
  for (const date of [15, 20, 18]) {
    const next = getRentalDraftForDay(draft, day(date), context);
    assert.deepEqual(next.startDate, day(11));
    assert.deepEqual(next.endDate, day(date));
    assert.equal(next.startTime, "16:30");
    assert.equal(next.endTime, "18:30");
    assert.equal(next.activeField, null);

    for (const newStart of [10, 22]) {
      const restarted = getRentalDraftForDay(next, day(newStart), context);
      assert.deepEqual(restarted.startDate, day(newStart));
      const completed = getRentalDraftForDay(restarted, day(25), context);
      assert.deepEqual(completed.startDate, day(newStart));
      assert.deepEqual(completed.endDate, day(25));
      assert.equal(completed.startTime, "16:30");
      assert.equal(completed.endTime, "18:30");
    }
  }
});

test("a return before pickup never moves pickup or reverses the range", () => {
  assert.deepEqual(getRentalDraftForDay(draft, day(10), context), draft);
});

test("same-day returns follow the rental rules", () => {
  assert.deepEqual(getRentalDraftForDay(draft, day(11), context), draft);
  const next = getRentalDraftForDay(draft, day(11), {
    ...context,
    pricingMode: "hour",
    minRentalMinutes: 60,
  });
  assert.deepEqual(next.startDate, day(11));
  assert.deepEqual(next.endDate, day(11));
  assert.equal(next.startTime, "16:30");
  assert.equal(next.endTime, "18:30");
});

test("editing pickup preserves a later return, then allows editing return", () => {
  const next = getRentalDraftForDay({ ...draft, activeField: "start" }, day(12), context);
  assert.deepEqual(next.startDate, day(12));
  assert.deepEqual(next.endDate, day(18));
  assert.equal(next.endTime, "18:30");
  const completed = getRentalDraftForDay(next, day(20), context);
  assert.deepEqual(completed.startDate, day(12));
  assert.deepEqual(completed.endDate, day(20));
});

test("moving pickup past return supplies a new valid default return", () => {
  const next = getRentalDraftForDay({ ...draft, activeField: "start" }, day(20), context);
  assert.deepEqual(next.startDate, day(20));
  assert.deepEqual(next.endDate, day(21));
});

test("opening return without dates still allows a complete range", () => {
  const next = getRentalDraftForDay(
    { ...draft, startDate: undefined, endDate: undefined },
    day(12),
    context,
  );
  const completed = getRentalDraftForDay(next, day(20), context);
  assert.deepEqual(completed.startDate, day(12));
  assert.deepEqual(completed.endDate, day(20));
});

test("the general period picker still starts a fresh range in two clicks", () => {
  const next = getRentalDraftForDay({ ...draft, activeField: null }, day(15), context);
  assert.deepEqual(next.startDate, day(15));
  const completed = getRentalDraftForDay(next, day(20), context);
  assert.deepEqual(completed.startDate, day(15));
  assert.deepEqual(completed.endDate, day(20));
});

test("the field the next tap fills: pickup first, the return while it is only the default", () => {
  const empty = { ...draft, startDate: undefined, endDate: undefined, activeField: null };
  assert.equal(getExpectedField(empty), "start");
  // Opened from the return field without dates: the pickup still comes first.
  assert.equal(getExpectedField({ ...empty, activeField: "end" }), "start");

  const started = getRentalDraftForDay(empty, day(12), context);
  assert.equal(started.endIsAuto, true);
  assert.equal(getExpectedField(started), "end");
  assert.equal(getExpectedField(getRentalDraftForDay(started, day(20), context)), null);

  const fromReturn = getRentalDraftForDay({ ...empty, activeField: "end" }, day(12), context);
  assert.equal(getExpectedField(fromReturn), "end");
  assert.equal(getExpectedField(getRentalDraftForDay(fromReturn, day(20), context)), null);
});

test("a field opened on a chosen period is the one the next tap fills", () => {
  assert.equal(getExpectedField({ ...draft, activeField: "start" }), "start");
  assert.equal(getExpectedField(draft), "end");
  assert.equal(getExpectedField({ ...draft, activeField: null }), null);
});

// Why a day is refused: today is Tuesday 10 September, the store needs two
// days' notice, is closed on Sundays and for an inventory, and the return is
// being chosen for a pickup on Tuesday 17.

const openDay = { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "18:00" }] };
const refusals = {
  ...context,
  advanceNoticeMinutes: 2 * 24 * 60,
  today: day(10),
  minDate: day(12),
  businessHours: {
    enabled: true,
    schedule: {
      0: { isOpen: false, ranges: [] },
      1: openDay,
      2: openDay,
      3: openDay,
      4: openDay,
      5: openDay,
      6: openDay,
    },
    closurePeriods: [
      { id: "before", name: "Inventory", startDate: "2030-09-09", endDate: "2030-09-11" },
      { id: "after", name: "Inventory", startDate: "2030-09-19", endDate: "2030-09-19" },
      { id: "unnamed", name: "  ", startDate: "2030-09-24", endDate: "2030-09-24" },
    ],
  },
};
const returning = { startDate: day(17), activeField: "end" } as const;
const everyDayUnavailable = () => true;

test("a refused day gives the first rule that refuses it, the product's availability last", () => {
  const refusalOf = (date: number) =>
    getDayRefusal(day(date), returning, refusals, everyDayUnavailable);

  // A Sunday gone by, in a closure: gone by first.
  assert.deepEqual(refusalOf(8), { code: "past" });
  assert.deepEqual(refusalOf(9), { code: "past" });
  // Today and tomorrow, the second in a closure: the advance notice.
  assert.deepEqual(refusalOf(10), { code: "advance_notice", duration: "2d" });
  assert.deepEqual(refusalOf(11), { code: "advance_notice", duration: "2d" });
  // A closure, named, then without a name: never "Closed: ".
  assert.deepEqual(refusalOf(19), { code: "closure_period", name: "Inventory" });
  assert.deepEqual(refusalOf(24), { code: "store_closed" });
  // A closed Sunday, before the pickup too: the store's week first.
  assert.deepEqual(refusalOf(15), { code: "store_closed" });
  assert.deepEqual(refusalOf(22), { code: "store_closed" });
  // Then the return's own rules, before the product's availability.
  assert.deepEqual(refusalOf(16), { code: "end_before_start" });
  assert.deepEqual(refusalOf(17), { code: "same_day_not_allowed" });
  assert.deepEqual(refusalOf(18), { code: "unavailable" });
});

test("a day no rule refuses is free, and the return's rules hold only while it is chosen", () => {
  assert.equal(getDayRefusal(day(18), returning, refusals), null);
  assert.equal(
    getDayRefusal(day(20), returning, refusals, () => false),
    null,
  );
  // Choosing the pickup, or no field open: a day before the pickup starts anew.
  assert.equal(getDayRefusal(day(16), { ...returning, activeField: "start" }, refusals), null);
  assert.equal(getDayRefusal(day(16), { ...returning, activeField: null }, refusals), null);
  // Hourly pricing allows the pickup's own day.
  assert.equal(
    getDayRefusal(day(17), returning, { ...refusals, pricingMode: "hour", minRentalMinutes: 60 }),
    null,
  );
  // No opening hours: a Sunday is a day like any other.
  assert.deepEqual(getDayRefusal(day(15), returning, { ...refusals, businessHours: undefined }), {
    code: "end_before_start",
  });
});

test("a caller's later floor reads as the advance notice, a day gone by as gone by", () => {
  const floored = { ...refusals, advanceNoticeMinutes: 24 * 60, minDate: day(13) };
  const picking = { startDate: undefined, activeField: null };
  assert.deepEqual(getDayRefusal(day(12), picking, floored), {
    code: "advance_notice",
    duration: "1d",
  });
  assert.deepEqual(getDayRefusal(day(9), picking, floored), { code: "past" });
  assert.equal(getDayRefusal(day(13), picking, floored), null);
});

test("a caller's floor with no advance notice never reads as a 0 min wait", () => {
  const tomorrow = { ...refusals, advanceNoticeMinutes: 0, today: day(12), minDate: day(13) };
  const picking = { startDate: undefined, activeField: null };
  assert.deepEqual(getDayRefusal(day(12), picking, tomorrow), { code: "past" });
  assert.equal(getDayRefusal(day(13), picking, tomorrow), null);
});
