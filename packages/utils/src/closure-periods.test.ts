import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { BusinessHours, ClosurePeriod } from "@louez/types";

import { getAvailableTimeSlots, isDateAvailable, isWithinBusinessHours } from "./business-hours";
import {
  closureReopeningLabel,
  getClosureTimeMode,
  getClosureWindowsOnDay,
  isClosedAllDay,
  isInClosurePeriod,
  isInLegacyClosureSpan,
  isLegacyTimedClosure,
  subtractClosures,
  toClosureDayKey,
} from "./closure-periods";

const TIMEZONE = "Europe/Paris";

/** An instant given on the Paris clock (winter: UTC+1). */
const paris = (local: string) => new Date(`${local}+01:00`);

const winterBreak: ClosurePeriod = {
  id: "winter",
  name: "Winter break",
  startDate: "2026-12-20",
  endDate: "2027-01-15",
  startTime: "21:00",
  endTime: "07:00",
  timeMode: "continuous",
};

const lunch: ClosurePeriod = {
  id: "lunch",
  name: "Lunch",
  startDate: "2026-12-01",
  endDate: "2026-12-05",
  startTime: "12:00",
  endTime: "14:00",
  timeMode: "daily",
};

describe("getClosureTimeMode", () => {
  test("whole days without hours, daily for closures saved before the choice", () => {
    assert.equal(
      getClosureTimeMode({ id: "a", name: "A", startDate: "2026-12-01", endDate: "2026-12-02" }),
      null,
    );
    const { timeMode: _mode, ...legacy } = lunch;
    assert.equal(getClosureTimeMode(legacy), "daily");
    assert.equal(getClosureTimeMode(winterBreak), "continuous");
  });
});

describe("continuous closures", () => {
  test("close from the start date and time to the end date and time, nights included", () => {
    const at = (local: string) => isInClosurePeriod(paris(local), [winterBreak], TIMEZONE);
    assert.equal(at("2026-12-20T20:59:00"), null);
    assert.equal(at("2026-12-20T21:00:00")?.id, "winter");
    assert.equal(at("2026-12-25T12:00:00")?.id, "winter");
    assert.equal(at("2027-01-15T06:59:00")?.id, "winter");
    assert.equal(at("2027-01-15T07:00:00"), null);
    assert.equal(at("2027-01-15T10:00:00"), null);
  });

  test("read the store's clock, not the server's", () => {
    // 20:30 UTC is 21:30 in Paris, already closed; 06:30 UTC on the 15th is 07:30 in Paris, open.
    assert.equal(
      isInClosurePeriod(new Date("2026-12-20T20:30:00Z"), [winterBreak], TIMEZONE)?.id,
      "winter",
    );
    assert.equal(
      isInClosurePeriod(new Date("2027-01-15T06:30:00Z"), [winterBreak], TIMEZONE),
      null,
    );
    // In New York, 21:30 Paris is still 15:30 on the 20th: the same instant is open there.
    assert.equal(
      isInClosurePeriod(new Date("2026-12-20T20:30:00Z"), [winterBreak], "America/New_York"),
      null,
    );
  });

  test("cut the first and last days, close the days between", () => {
    assert.deepEqual(getClosureWindowsOnDay("2026-12-20", [winterBreak]), [
      { from: "21:00", to: "24:00" },
    ]);
    assert.deepEqual(getClosureWindowsOnDay("2027-01-01", [winterBreak]), [
      { from: "00:00", to: "24:00" },
    ]);
    assert.deepEqual(getClosureWindowsOnDay("2027-01-15", [winterBreak]), [
      { from: "00:00", to: "07:00" },
    ]);
    assert.equal(isClosedAllDay("2026-12-20", [winterBreak]), false);
    assert.equal(isClosedAllDay("2027-01-01", [winterBreak]), true);
    assert.equal(isClosedAllDay("2027-01-15", [winterBreak]), false);
  });
});

describe("daily closures", () => {
  test("close the same hours on each day of the period", () => {
    const at = (local: string) => isInClosurePeriod(paris(local), [lunch], TIMEZONE);
    assert.equal(at("2026-12-01T11:59:00"), null);
    assert.equal(at("2026-12-01T12:00:00")?.id, "lunch");
    assert.equal(at("2026-12-03T13:30:00")?.id, "lunch");
    assert.equal(at("2026-12-03T14:00:00"), null);
    assert.equal(at("2026-12-03T20:00:00"), null);
    assert.equal(at("2026-12-06T12:30:00"), null);
    assert.equal(isClosedAllDay("2026-12-03", [lunch]), false);
  });

  test("a closure with hours and no mode keeps reading as daily", () => {
    const legacy: ClosurePeriod = { ...winterBreak, startTime: "08:00", endTime: "10:00" };
    delete legacy.timeMode;
    assert.equal(isInClosurePeriod(paris("2026-12-25T09:00:00"), [legacy], TIMEZONE)?.id, "winter");
    assert.equal(isInClosurePeriod(paris("2026-12-25T12:00:00"), [legacy], TIMEZONE), null);
  });
});

describe("whole-day closures", () => {
  const holiday: ClosurePeriod = {
    id: "holiday",
    name: "Holiday",
    startDate: "2026-12-25",
    endDate: "2026-12-26",
  };

  test("close every minute of their days, on the store's clock", () => {
    assert.equal(
      isInClosurePeriod(paris("2026-12-25T00:00:00"), [holiday], TIMEZONE)?.id,
      "holiday",
    );
    assert.equal(
      isInClosurePeriod(paris("2026-12-26T23:59:00"), [holiday], TIMEZONE)?.id,
      "holiday",
    );
    // 23:30 UTC on the 24th is already the 25th in Paris.
    assert.equal(
      isInClosurePeriod(new Date("2026-12-24T23:30:00Z"), [holiday], TIMEZONE)?.id,
      "holiday",
    );
    assert.equal(isInClosurePeriod(paris("2026-12-27T00:00:00"), [holiday], TIMEZONE), null);
    assert.equal(isClosedAllDay("2026-12-25", [holiday]), true);
  });

  test("still read a date stored as a full ISO string", () => {
    const stored = {
      ...holiday,
      startDate: "2026-12-25T00:00:00.000Z",
      endDate: "2026-12-25T00:00:00.000Z",
    };
    assert.equal(isClosedAllDay("2026-12-25", [stored]), true);
  });
});

describe("closures together", () => {
  test("a day is closed all day when several closures cover it end to end", () => {
    const evening: ClosurePeriod = {
      id: "evening",
      name: "Evening",
      startDate: "2027-01-15",
      endDate: "2027-01-15",
      startTime: "07:00",
      endTime: "23:59",
      timeMode: "daily",
    };
    assert.equal(isClosedAllDay("2027-01-15", [winterBreak, evening]), false);
    const rest = { ...evening, endTime: undefined, startTime: undefined, timeMode: undefined };
    assert.equal(isClosedAllDay("2027-01-15", [winterBreak, rest]), true);
  });

  test("opening ranges lose what the closures close", () => {
    const ranges = [
      { openTime: "09:00", closeTime: "12:00" },
      { openTime: "13:00", closeTime: "18:00" },
    ];
    assert.deepEqual(subtractClosures(ranges, "2026-12-20", [winterBreak]), ranges);
    assert.deepEqual(subtractClosures(ranges, "2026-12-02", [lunch]), [
      { openTime: "09:00", closeTime: "12:00" },
      { openTime: "14:00", closeTime: "18:00" },
    ]);
    assert.deepEqual(
      subtractClosures([{ openTime: "06:00", closeTime: "22:00" }], "2026-12-20", [winterBreak]),
      [{ openTime: "06:00", closeTime: "21:00" }],
    );
    assert.deepEqual(
      subtractClosures([{ openTime: "06:00", closeTime: "22:00" }], "2027-01-15", [winterBreak]),
      [{ openTime: "07:00", closeTime: "22:00" }],
    );
    assert.deepEqual(subtractClosures(ranges, "2027-01-01", [winterBreak]), []);
  });
});

describe("business hours with a continuous closure", () => {
  const openEveryDay = { isOpen: true, ranges: [{ openTime: "06:00", closeTime: "22:00" }] };
  const hours: BusinessHours = {
    enabled: true,
    schedule: {
      0: openEveryDay,
      1: openEveryDay,
      2: openEveryDay,
      3: openEveryDay,
      4: openEveryDay,
      5: openEveryDay,
      6: openEveryDay,
    },
    closurePeriods: [winterBreak],
  };

  test("pickups stop at the start time and start again at the end time", () => {
    assert.equal(isWithinBusinessHours(paris("2026-12-20T20:00:00"), hours, TIMEZONE).valid, true);
    assert.equal(
      isWithinBusinessHours(paris("2026-12-20T21:30:00"), hours, TIMEZONE).reason,
      "closure_period",
    );
    assert.equal(
      isWithinBusinessHours(paris("2027-01-10T12:00:00"), hours, TIMEZONE).reason,
      "closure_period",
    );
    assert.equal(isWithinBusinessHours(paris("2027-01-15T07:00:00"), hours, TIMEZONE).valid, true);
  });

  test("only the days in between are unavailable as a whole", () => {
    assert.equal(isDateAvailable(paris("2026-12-20T12:00:00"), hours, TIMEZONE).available, true);
    assert.equal(isDateAvailable(paris("2027-01-01T12:00:00"), hours, TIMEZONE).available, false);
    assert.equal(isDateAvailable(paris("2027-01-15T12:00:00"), hours, TIMEZONE).available, true);
  });
});

describe("calendar days from a date picker", () => {
  const openEveryDay = { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "18:00" }] };
  const week = {
    0: openEveryDay,
    1: openEveryDay,
    2: openEveryDay,
    3: openEveryDay,
    4: openEveryDay,
    5: openEveryDay,
    6: openEveryDay,
  };

  test("read the day the visitor clicked as the store's day, whatever the visitor's time zone", () => {
    const hours: BusinessHours = {
      enabled: true,
      schedule: week,
      closurePeriods: [
        { id: "x", name: "Christmas", startDate: "2026-12-25", endDate: "2026-12-25" },
      ],
    };
    // Local midnight: on a machine east of New York, already the 24th's evening there.
    const christmas = new Date(2026, 11, 25);
    const boxingDay = new Date(2026, 11, 26);
    assert.equal(isDateAvailable(christmas, hours, "America/New_York").available, false);
    assert.equal(isDateAvailable(boxingDay, hours, "America/New_York").available, true);
  });

  test("a day whose opening hours all fall in a closure is not available", () => {
    const hours: BusinessHours = {
      enabled: true,
      schedule: week,
      closurePeriods: [
        {
          id: "x",
          name: "Move",
          startDate: "2026-12-20",
          endDate: "2026-12-22",
          startTime: "08:00",
          endTime: "10:00",
          timeMode: "continuous",
        },
      ],
    };
    assert.equal(isDateAvailable(new Date(2026, 11, 20), hours, TIMEZONE).reason, "closure_period");
    assert.equal(isDateAvailable(new Date(2026, 11, 21), hours, TIMEZONE).available, false);
    assert.equal(isDateAvailable(new Date(2026, 11, 22), hours, TIMEZONE).available, true);
  });

  test("a morning-only day closed for its hours names the closure, though noon is free", () => {
    const morning = { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "11:00" }] };
    const stocktake: ClosurePeriod = {
      id: "s",
      name: "Stocktake",
      startDate: "2026-12-21",
      endDate: "2026-12-21",
      startTime: "09:00",
      endTime: "11:00",
      timeMode: "daily",
    };
    const hours: BusinessHours = {
      enabled: true,
      schedule: { ...week, 1: morning },
      closurePeriods: [
        {
          id: "l",
          name: "Lunch",
          startDate: "2026-12-21",
          endDate: "2026-12-21",
          startTime: "12:00",
          endTime: "13:00",
          timeMode: "daily",
        },
        stocktake,
      ],
    };
    // Monday 21 December 2026.
    const monday = isDateAvailable(new Date(2026, 11, 21), hours, TIMEZONE);
    assert.equal(monday.available, false);
    assert.equal(monday.reason, "closure_period");
    assert.equal(monday.closurePeriod?.name, "Stocktake");

    // Taken by two closures, the one with a name speaks for the day.
    const shared: BusinessHours = {
      ...hours,
      closurePeriods: [
        { ...stocktake, id: "u", name: " ", endTime: "10:00" },
        { ...stocktake, startTime: "10:00" },
      ],
    };
    assert.equal(isDateAvailable(new Date(2026, 11, 21), shared, TIMEZONE).closurePeriod?.id, "s");
  });
});

describe("closures saved with hours before the modes existed (no timeMode)", () => {
  // As prod saved a whole day picked with its default hours.
  const legacy: ClosurePeriod = {
    id: "legacy",
    name: "Inventory",
    startDate: "2026-12-02",
    endDate: "2026-12-03",
    startTime: "00:00",
    endTime: "23:30",
  };
  const week: BusinessHours["schedule"] = Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6].map((day) => [
      day,
      { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "23:30" }] },
    ]),
  ) as BusinessHours["schedule"];

  test("are recognised, and new closures are not", () => {
    assert.equal(isLegacyTimedClosure(legacy), true);
    assert.equal(isLegacyTimedClosure(lunch), false);
    assert.equal(
      isLegacyTimedClosure({ ...legacy, startTime: undefined, endTime: undefined }),
      false,
    );
  });

  test("keep their end minute closed, as prod compared time <= endTime", () => {
    assert.equal(isInClosurePeriod(paris("2026-12-02T23:30:00"), [legacy], TIMEZONE)?.id, "legacy");
    assert.equal(isInClosurePeriod(paris("2026-12-02T23:31:00"), [legacy], TIMEZONE), null);
  });

  test("never make a date unavailable on their own: only their slots close", () => {
    const hours: BusinessHours = { enabled: true, schedule: week, closurePeriods: [legacy] };
    // Every opening minute is covered, yet prod left the date selectable.
    assert.equal(isDateAvailable(new Date(2026, 11, 2), hours, TIMEZONE).available, true);
    assert.deepEqual(getAvailableTimeSlots(new Date(2026, 11, 2), hours, 30, TIMEZONE), []);
    assert.ok(getAvailableTimeSlots(new Date(2026, 11, 4), hours, 30, TIMEZONE).includes("09:00"));
  });
});

describe("old timed closures across days, and stored dates", () => {
  const move: ClosurePeriod = {
    id: "move",
    name: "Move",
    startDate: "2026-12-20",
    endDate: "2026-12-22",
    startTime: "14:00",
    endTime: "10:00",
  };

  test("read as one block for an extension's return date (prod)", () => {
    assert.equal(isInLegacyClosureSpan(paris("2026-12-21T11:00:00"), move, TIMEZONE), true);
    assert.equal(isInLegacyClosureSpan(paris("2026-12-20T13:59:00"), move, TIMEZONE), false);
    assert.equal(isInLegacyClosureSpan(paris("2026-12-22T10:01:00"), move, TIMEZONE), false);
    assert.equal(
      isInLegacyClosureSpan(
        paris("2026-12-21T11:00:00"),
        { ...move, timeMode: "continuous" },
        TIMEZONE,
      ),
      false,
    );
  });

  test("announce their end time, not the minute after", () => {
    const lunch: ClosurePeriod = {
      ...move,
      startDate: "2026-12-02",
      endDate: "2026-12-02",
      startTime: "12:00",
      endTime: "14:00",
    };
    assert.equal(closureReopeningLabel("14:01", "2026-12-02", [lunch]), "14:00");
    assert.equal(closureReopeningLabel("14:01", "2026-12-03", [lunch]), "14:01");
    assert.equal(closureReopeningLabel("09:00", "2026-12-02", [lunch]), "09:00");
  });

  test("a stored full ISO instant gives its UTC day, as prod's parseISO on a UTC server", () => {
    assert.equal(toClosureDayKey("2026-12-24"), "2026-12-24");
    assert.equal(toClosureDayKey("2025-12-31T23:00:00Z"), "2025-12-31");
    assert.equal(toClosureDayKey("2026-01-01T00:30:00+01:00"), "2025-12-31");
    assert.equal(toClosureDayKey("2026-01-01T00:00:00"), "2026-01-01");
  });
});
