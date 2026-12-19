import assert from "node:assert/strict";
import { test } from "node:test";

import type { BusinessHours } from "@louez/types";

import {
  buildOpeningHoursRows,
  buildOpeningHoursSpecification,
  buildOpeningHoursTabs,
  formatClosurePeriod,
  getUpcomingClosures,
} from "./util.opening-hours";

const open = (ranges: [string, string][]) => ({
  isOpen: true,
  ranges: ranges.map(([openTime, closeTime]) => ({ openTime, closeTime })),
});
const closed = { isOpen: false, ranges: [] };

const hours: BusinessHours = {
  enabled: true,
  schedule: {
    0: closed,
    1: open([
      ["09:00", "12:00"],
      ["14:00", "18:00"],
    ]),
    2: open([
      ["09:00", "12:00"],
      ["14:00", "18:00"],
    ]),
    3: open([
      ["09:00", "12:00"],
      ["14:00", "18:00"],
    ]),
    4: open([
      ["09:00", "12:00"],
      ["14:00", "18:00"],
    ]),
    5: open([
      ["09:00", "12:00"],
      ["14:00", "18:00"],
    ]),
    6: open([["10:00", "17:00"]]),
  },
  closurePeriods: [
    { id: "a", name: "Noël", startDate: "2026-12-24", endDate: "2026-12-26" },
    { id: "b", name: "Inventaire", startDate: "2026-01-05", endDate: "2026-01-06" },
    { id: "c", name: "Toussaint", startDate: "2026-11-01", endDate: "2026-11-02" },
  ],
};

// Hours saved before a day could hold several ranges: one openTime/closeTime per
// day, kept as stored until the merchant saves the hours again.
const legacyHours = {
  enabled: true,
  schedule: {
    0: { isOpen: false, openTime: "09:00", closeTime: "18:00" },
    1: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
    2: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
    3: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
    4: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
    5: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
    6: { isOpen: true, openTime: "09:00", closeTime: "12:00" },
  },
  closurePeriods: [],
} as unknown as BusinessHours;

test("folds consecutive days with the same hours into one row, Monday first", () => {
  const rows = buildOpeningHoursRows(hours, "fr-FR");
  assert.deepEqual(
    rows.map((row) => [row.days, row.isOpen, row.ranges.length]),
    [
      ["lundi – vendredi", true, 2],
      ["samedi", true, 1],
      ["dimanche", false, 0],
    ],
  );
  assert.equal(rows[0].ranges[0], "9:00 – 12:00");
});

test("returns nothing when hours are not configured", () => {
  assert.deepEqual(buildOpeningHoursRows(undefined, "fr-FR"), []);
  assert.deepEqual(buildOpeningHoursRows({ ...hours, enabled: false }, "fr-FR"), []);
  assert.deepEqual(buildOpeningHoursSpecification(undefined), []);
});

test("groups schema.org specifications by identical range", () => {
  const spec = buildOpeningHoursSpecification(hours);
  assert.deepEqual(spec, [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "09:00",
      closes: "12:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "14:00",
      closes: "18:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Saturday"],
      opens: "10:00",
      closes: "17:00",
    },
  ]);
});

test("reads hours stored in the legacy single-range format", () => {
  assert.deepEqual(
    buildOpeningHoursRows(legacyHours, "fr-FR").map((row) => [row.days, row.isOpen, row.ranges]),
    [
      ["lundi – vendredi", true, ["9:00 – 18:00"]],
      ["samedi", true, ["9:00 – 12:00"]],
      ["dimanche", false, []],
    ],
  );
  assert.deepEqual(buildOpeningHoursSpecification(legacyHours), [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "09:00",
      closes: "18:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Saturday"],
      opens: "09:00",
      closes: "12:00",
    },
  ]);
});

test("lists only closures that are not over, soonest first", () => {
  const upcoming = getUpcomingClosures(hours.closurePeriods, new Date("2026-09-08T10:00:00Z"));
  assert.deepEqual(
    upcoming.map((closure) => closure.name),
    ["Toussaint", "Noël"],
  );
});

test("writes a closure's dates and hours as its mode reads them", () => {
  const [lunch, winter, holiday] = getUpcomingClosures(
    [
      { id: "h", name: "Noël", startDate: "2026-12-25", endDate: "2026-12-25" },
      {
        id: "w",
        name: "Hiver",
        startDate: "2026-12-20",
        endDate: "2027-01-15",
        startTime: "21:00",
        endTime: "07:00",
        timeMode: "continuous",
      },
      {
        id: "l",
        name: "Pause",
        startDate: "2026-12-01",
        endDate: "2026-12-05",
        startTime: "12:00",
        endTime: "14:00",
        timeMode: "daily",
      },
    ],
    new Date("2026-11-01T10:00:00Z"),
  );
  assert.deepEqual(formatClosurePeriod(lunch!, "en-US"), {
    dates: "1 Dec – 5 Dec",
    daily: { start: "12:00 PM", end: "2:00 PM" },
  });
  assert.deepEqual(formatClosurePeriod(winter!, "en-US"), {
    dates: "20 Dec 9:00 PM – 15 Jan 7:00 AM",
    daily: null,
  });
  assert.deepEqual(formatClosurePeriod(holiday!, "en-US"), { dates: "25 Dec", daily: null });
});

test("shows a closure saved with hours before the modes existed by its dates alone, as prod did", () => {
  const [legacy] = getUpcomingClosures(
    [
      {
        id: "l",
        name: "Inventaire",
        startDate: "2026-12-01",
        endDate: "2026-12-02",
        startTime: "00:00",
        endTime: "23:30",
      },
    ],
    new Date("2026-11-01T10:00:00Z"),
  );
  assert.equal(legacy!.hours, null);
  assert.deepEqual(formatClosurePeriod(legacy!, "en-US"), { dates: "1 Dec – 2 Dec", daily: null });
});

test("keeps a closure listed until its last day is over on the store's calendar", () => {
  const closures = [{ id: "x", name: "Noël", startDate: "2026-12-25", endDate: "2026-12-25" }];
  // 20:00 on the 25th in New York, already the 26th in UTC.
  const evening = new Date("2026-12-26T01:00:00Z");
  assert.equal(getUpcomingClosures(closures, evening, "America/New_York").length, 1);
  assert.equal(getUpcomingClosures(closures, evening).length, 0);
});

test("buildOpeningHoursTabs returns null when no seasonal schedules exist", () => {
  assert.equal(buildOpeningHoursTabs(hours, "fr-FR", "Europe/Paris"), null);
});

test("buildOpeningHoursTabs opens on the active season and falls back to default outside seasons", () => {
  const summerDay = open([["09:00", "20:00"]]);
  const seasonalHours: BusinessHours = {
    ...hours,
    seasonalSchedules: [
      {
        id: "summer",
        name: "Haute saison",
        startDate: "2026-07-01",
        endDate: "2026-08-31",
        schedule: {
          0: summerDay,
          1: summerDay,
          2: summerDay,
          3: summerDay,
          4: summerDay,
          5: summerDay,
          6: summerDay,
        },
      },
    ],
  };

  const inSummer = buildOpeningHoursTabs(
    seasonalHours,
    "fr-FR",
    "Europe/Paris",
    new Date("2026-07-15T10:00:00Z"),
  );
  assert.ok(inSummer);
  assert.equal(inSummer.defaultTabId, "summer");
  assert.equal(inSummer.tabs.length, 2);
  assert.equal(inSummer.tabs.find((t) => t.id === "summer")?.isCurrent, true);
  assert.equal(inSummer.tabs.find((t) => t.id === "default")?.isCurrent, false);

  const inWinter = buildOpeningHoursTabs(
    seasonalHours,
    "fr-FR",
    "Europe/Paris",
    new Date("2026-01-15T10:00:00Z"),
  );
  assert.ok(inWinter);
  assert.equal(inWinter.defaultTabId, "default");
  assert.equal(inWinter.tabs.find((t) => t.id === "default")?.isCurrent, true);

  const summerSpec = buildOpeningHoursSpecification(
    seasonalHours,
    "Europe/Paris",
    new Date("2026-07-15T10:00:00Z"),
  );
  assert.equal(summerSpec.length, 1);
  assert.equal(summerSpec[0].opens, "09:00");
  assert.equal(summerSpec[0].closes, "20:00");
  assert.equal(summerSpec[0].dayOfWeek.length, 7);
});
