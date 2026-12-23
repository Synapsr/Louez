import assert from "node:assert/strict";
import { test } from "node:test";

import { isTrafficRollupHour, toTrafficDay } from "./util.traffic-day";

test("a store's traffic is rolled up at 3 AM on its own clock", () => {
  assert.equal(isTrafficRollupHour(new Date("2026-08-15T01:00:00Z"), "Europe/Paris"), true);
  assert.equal(isTrafficRollupHour(new Date("2026-08-15T01:00:00Z"), "America/Los_Angeles"), false);
  assert.equal(isTrafficRollupHour(new Date("2026-08-15T10:00:00Z"), "America/Los_Angeles"), true);
});

test("a clock change neither skips nor repeats a day", () => {
  // The hourly ticks of 27 to 30 March and of 23 to 26 October 2026, in Paris.
  for (const start of ["2026-03-26T23:00:00Z", "2026-10-22T22:00:00Z"]) {
    const ticks = Array.from(
      { length: 95 },
      (_, hour) => new Date(Date.parse(start) + hour * 60 * 60 * 1000),
    );
    const days = ticks
      .filter((tick) => isTrafficRollupHour(tick, "Europe/Paris"))
      .map((tick) => toTrafficDay(tick, "Europe/Paris").toISOString());
    assert.equal(days.length, 4);
    assert.equal(new Set(days).size, 4);
  }
});

test("a day is kept as midnight UTC of the store's calendar day", () => {
  // 14 August at 22:00 in Los Angeles, already the 15th in UTC.
  const evening = new Date("2026-08-15T05:00:00Z");
  assert.equal(
    toTrafficDay(evening, "America/Los_Angeles").toISOString(),
    "2026-08-14T00:00:00.000Z",
  );
  assert.equal(toTrafficDay(evening, "Europe/Paris").toISOString(), "2026-08-15T00:00:00.000Z");
});
