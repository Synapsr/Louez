import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { BusinessHours } from "@louez/types";

import {
  findActiveSeasonalSchedule,
  getAvailableTimeSlots,
  getDaySchedule,
  isWithinBusinessHours,
  resolveScheduleForDate,
} from "./business-hours";

const closedDay = { isOpen: false, ranges: [{ openTime: "09:00", closeTime: "18:00" }] };
const standardDay = { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "18:00" }] };
const summerDay = { isOpen: true, ranges: [{ openTime: "08:30", closeTime: "20:00" }] };

const makeSchedule = (day: typeof closedDay) => ({
  0: day,
  1: day,
  2: day,
  3: day,
  4: day,
  5: day,
  6: day,
});

const hoursWithSummerSeason: BusinessHours = {
  enabled: true,
  schedule: {
    ...makeSchedule(standardDay),
    0: closedDay, // Closed Sundays in standard season
  },
  closurePeriods: [],
  seasonalSchedules: [
    {
      id: "summer",
      name: "Haute saison",
      startDate: "2026-07-01",
      endDate: "2026-08-31",
      schedule: makeSchedule(summerDay), // Open 7/7 08:30–20:00 in summer
    },
  ],
};

describe("seasonal business hours resolution", () => {
  test("falls back to default schedule when no seasonalSchedules exist", () => {
    const plainHours: BusinessHours = {
      enabled: true,
      schedule: makeSchedule(standardDay),
      closurePeriods: [],
    };
    const date = new Date("2026-07-15T10:00:00Z");

    assert.equal(findActiveSeasonalSchedule(plainHours, date, "Europe/Paris"), null);
    assert.deepEqual(resolveScheduleForDate(plainHours, date, "Europe/Paris"), plainHours.schedule);
  });

  test("activates seasonal schedule inside inclusive start/end boundaries", () => {
    const startDay = new Date("2026-07-01T08:00:00Z");
    const endDay = new Date("2026-08-31T18:00:00Z");
    const dayBefore = new Date("2026-06-30T10:00:00Z");
    const dayAfter = new Date("2026-09-01T10:00:00Z");

    assert.equal(
      findActiveSeasonalSchedule(hoursWithSummerSeason, startDay, "Europe/Paris")?.id,
      "summer",
    );
    assert.equal(
      findActiveSeasonalSchedule(hoursWithSummerSeason, endDay, "Europe/Paris")?.id,
      "summer",
    );
    assert.equal(
      findActiveSeasonalSchedule(hoursWithSummerSeason, dayBefore, "Europe/Paris"),
      null,
    );
    assert.equal(
      findActiveSeasonalSchedule(hoursWithSummerSeason, dayAfter, "Europe/Paris"),
      null,
    );
  });

  test("honors store timezone at midnight boundaries", () => {
    // 2026-06-30T22:30Z is already 2026-07-01 00:30 in Europe/Paris (UTC+2 in summer)
    const parisJulyFirst = new Date("2026-06-30T22:30:00Z");
    assert.equal(
      findActiveSeasonalSchedule(hoursWithSummerSeason, parisJulyFirst, "Europe/Paris")?.id,
      "summer",
    );
    assert.equal(
      findActiveSeasonalSchedule(hoursWithSummerSeason, parisJulyFirst, "UTC"),
      null,
    );
  });

  test("getDaySchedule, isWithinBusinessHours and getAvailableTimeSlots use the seasonal schedule", () => {
    // Sunday 2026-07-12: closed in default schedule, open 08:30-20:00 in summer
    const summerSunday = new Date("2026-07-12T17:00:00Z"); // 19:00 Paris
    const winterSunday = new Date("2026-01-11T10:00:00Z"); // 11:00 Paris

    assert.equal(getDaySchedule(summerSunday, hoursWithSummerSeason, "Europe/Paris").isOpen, true);
    assert.equal(getDaySchedule(winterSunday, hoursWithSummerSeason, "Europe/Paris").isOpen, false);

    assert.equal(
      isWithinBusinessHours(summerSunday, hoursWithSummerSeason, "Europe/Paris").valid,
      true,
    );
    assert.equal(
      isWithinBusinessHours(winterSunday, hoursWithSummerSeason, "Europe/Paris").valid,
      false,
    );

    const summerSlots = getAvailableTimeSlots(summerSunday, hoursWithSummerSeason, 60, "Europe/Paris");
    const winterSlots = getAvailableTimeSlots(winterSunday, hoursWithSummerSeason, 60, "Europe/Paris");
    assert.ok(summerSlots.includes("08:30"));
    assert.ok(summerSlots.includes("19:30"));
    assert.deepEqual(winterSlots, []);
  });
});
