import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { storeDayFrom, storeDayKey } from "@louez/utils";

import {
  getDaysToRollUp,
  toTrafficDay,
  trafficDayKey,
  type TrafficRollup,
} from "./util.traffic-day";

const HOUR = 3_600_000;

test("a day is kept as midnight UTC of the store's calendar day", () => {
  // 14 August at 22:00 in Los Angeles, already the 15th in UTC.
  const evening = new Date("2026-08-15T05:00:00Z");
  assert.equal(
    toTrafficDay(evening, "America/Los_Angeles").toISOString(),
    "2026-08-14T00:00:00.000Z",
  );
  assert.equal(toTrafficDay(evening, "Europe/Paris").toISOString(), "2026-08-15T00:00:00.000Z");
});

describe("the days left to roll up", () => {
  /** The days an hourly job rolls up in turn, from `start`: each run writes what it was given. */
  const runHourly = ({
    timezone,
    start,
    hours,
    rollups = [],
    missed = () => false,
  }: {
    timezone: string;
    start: string;
    hours: number;
    rollups?: TrafficRollup[];
    missed?: (tick: Date) => boolean;
  }) => {
    const openedAt = new Date(start);
    let written = rollups;
    return Array.from({ length: hours }, (_, hour) => new Date(Date.parse(start) + hour * HOUR))
      .filter((tick) => !missed(tick))
      .flatMap((now) => {
        const days = getDaysToRollUp({ now, timezone, openedAt, rollups: written });
        const dates = days.map((day) => trafficDayKey(day));
        written = [
          ...written.filter(
            (rollup) => !dates.some((date) => date.getTime() === rollup.date.getTime()),
          ),
          ...dates.map((date) => ({ date, updatedAt: now })),
        ];
        return days.map((day) => ({ day: storeDayKey(day), at: now.toISOString() }));
      });
  };

  test("a day is rolled up once, by the first run after it ends", () => {
    assert.deepEqual(
      runHourly({ timezone: "Europe/Paris", start: "2026-08-13T22:10:00Z", hours: 72 }),
      [
        { day: "2026-08-14", at: "2026-08-14T22:10:00.000Z" },
        { day: "2026-08-15", at: "2026-08-15T22:10:00.000Z" },
      ],
    );
  });

  test("a clock change neither skips nor repeats a day", () => {
    // Helsinki has no 3 AM on 29 March 2026 and two on 25 October.
    assert.deepEqual(
      runHourly({ timezone: "Europe/Helsinki", start: "2026-03-27T22:10:00Z", hours: 72 }),
      [
        { day: "2026-03-28", at: "2026-03-28T22:10:00.000Z" },
        { day: "2026-03-29", at: "2026-03-29T21:10:00.000Z" },
        { day: "2026-03-30", at: "2026-03-30T21:10:00.000Z" },
      ],
    );
    assert.deepEqual(
      runHourly({ timezone: "Europe/Helsinki", start: "2026-10-23T21:10:00Z", hours: 74 }),
      [
        { day: "2026-10-24", at: "2026-10-24T21:10:00.000Z" },
        { day: "2026-10-25", at: "2026-10-25T22:10:00.000Z" },
        { day: "2026-10-26", at: "2026-10-26T22:10:00.000Z" },
      ],
    );
  });

  test("a midnight a clock change skips opens its own day, not the one before", () => {
    // Santiago goes from 00:00 to 01:00 on 6 September 2026.
    assert.deepEqual(
      runHourly({ timezone: "America/Santiago", start: "2026-09-05T04:10:00Z", hours: 72 }),
      [
        { day: "2026-09-05", at: "2026-09-06T04:10:00.000Z" },
        { day: "2026-09-06", at: "2026-09-07T03:10:00.000Z" },
        { day: "2026-09-07", at: "2026-09-08T03:10:00.000Z" },
      ],
    );
  });

  test("the next run makes up the runs that were missed", () => {
    assert.deepEqual(
      runHourly({
        timezone: "Europe/Paris",
        start: "2026-08-13T22:10:00Z",
        hours: 80,
        // The job is down from the evening of the 14th to the noon of the 16th.
        missed: (tick) =>
          tick > new Date("2026-08-14T20:00:00Z") && tick < new Date("2026-08-16T10:00:00Z"),
      }),
      [
        { day: "2026-08-14", at: "2026-08-16T10:10:00.000Z" },
        { day: "2026-08-15", at: "2026-08-16T10:10:00.000Z" },
        { day: "2026-08-16", at: "2026-08-16T22:10:00.000Z" },
      ],
    );
  });

  test("a store that moves west counts again the day its new zone had not ended", () => {
    // The 14th was over in Paris at 22:10 UTC; in Los Angeles it ends at 07:00.
    const rollups = ["2026-08-13", "2026-08-14"].map((date) => ({
      date: new Date(`${date}T00:00:00Z`),
      updatedAt: new Date("2026-08-14T22:10:00Z"),
    }));
    const daysAt = (now: string) =>
      getDaysToRollUp({
        now: new Date(now),
        timezone: "America/Los_Angeles",
        openedAt: new Date("2026-08-13T12:00:00Z"),
        rollups,
      }).map(storeDayKey);
    assert.deepEqual(daysAt("2026-08-14T23:10:00Z"), []);
    assert.deepEqual(daysAt("2026-08-15T07:10:00Z"), ["2026-08-14"]);
  });

  test("the past is made up as far as the raw traffic is whole, and no further", () => {
    const now = new Date("2026-12-23T10:10:00Z");
    const days = (openedAt: string) =>
      getDaysToRollUp({ now, timezone: "UTC", openedAt: new Date(openedAt), rollups: [] });
    const all = days("2025-01-01T00:00:00Z");
    assert.equal(all.length, 88);
    assert.equal(all.at(-1), storeDayFrom("2026-12-22"));
    assert.deepEqual(days("2026-12-21T15:00:00Z").map(storeDayKey), ["2026-12-21", "2026-12-22"]);
    assert.deepEqual(days("2026-12-23T08:00:00Z"), []);
  });
});
