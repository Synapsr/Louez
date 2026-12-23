import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const utils: Record<string, unknown> = createRequire(import.meta.url)("@louez/utils");
mock.module("@louez/utils", { namedExports: utils });

const { isTodayOperation, storePeriodBounds, storeTodayBounds } =
  await import("./util.reservation-period");

describe("storeTodayBounds", () => {
  test("reads today on the store's clock, not the server's", () => {
    // 23:30 UTC on the 20th is already the 21st in Paris.
    const bounds = storeTodayBounds(new Date("2026-11-20T23:30:00Z"), "Europe/Paris");
    assert.deepEqual(bounds, {
      start: new Date("2026-11-20T23:00:00Z"),
      end: new Date("2026-11-21T23:00:00Z"),
    });
  });

  test("takes the following days in", () => {
    assert.deepEqual(storeTodayBounds(new Date("2026-08-15T05:00:00Z"), "America/Los_Angeles", 3), {
      start: new Date("2026-08-14T07:00:00Z"),
      end: new Date("2026-08-17T07:00:00Z"),
    });
  });

  test("falls back to UTC without a valid time zone", () => {
    const now = new Date("2026-11-20T10:00:00Z");
    const expected = {
      start: new Date("2026-11-20T00:00:00Z"),
      end: new Date("2026-11-21T00:00:00Z"),
    };
    assert.deepEqual(storeTodayBounds(now, undefined), expected);
    assert.deepEqual(storeTodayBounds(now, "Not/AZone"), expected);
  });
});

describe("storePeriodBounds", () => {
  // Sunday 1 November at 20:00 in Los Angeles, already Monday in UTC.
  const now = new Date("2026-11-02T04:00:00Z");

  test("cuts the week on the store's Monday, across a clock change", () => {
    // The clocks move back that Sunday: -07:00, then -08:00.
    assert.deepEqual(storePeriodBounds("week", now, "America/Los_Angeles"), {
      start: new Date("2026-10-26T07:00:00Z"),
      end: new Date("2026-11-02T08:00:00Z"),
    });
    assert.deepEqual(storePeriodBounds("week", now, "Europe/Paris"), {
      start: new Date("2026-11-01T23:00:00Z"),
      end: new Date("2026-11-08T23:00:00Z"),
    });
  });

  test("cuts the month at the store's midnights", () => {
    assert.deepEqual(storePeriodBounds("month", now, "America/Los_Angeles"), {
      start: new Date("2026-11-01T07:00:00Z"),
      end: new Date("2026-12-01T08:00:00Z"),
    });
  });
});

describe("isTodayOperation", () => {
  const bounds = storeTodayBounds(new Date("2026-11-20T10:00:00Z"), "Europe/Paris");
  const dates = {
    startDate: new Date("2026-11-10T09:00:00Z"),
    endDate: new Date("2026-11-30T17:00:00Z"),
    pickedUpAt: null,
    returnedAt: null,
  };

  test("holds a departure and a return of the day", () => {
    assert.equal(
      isTodayOperation({ ...dates, startDate: new Date("2026-11-20T16:00:00Z") }, bounds),
      true,
    );
    assert.equal(
      isTodayOperation({ ...dates, endDate: new Date("2026-11-20T17:00:00Z") }, bounds),
      true,
    );
  });

  test("keeps what was handed over or returned today, even off its dates", () => {
    assert.equal(
      isTodayOperation({ ...dates, pickedUpAt: new Date("2026-11-20T08:00:00Z") }, bounds),
      true,
    );
    assert.equal(
      isTodayOperation({ ...dates, returnedAt: new Date("2026-11-20T15:00:00Z") }, bounds),
      true,
    );
  });

  test("leaves out a rental only running through today", () => {
    assert.equal(isTodayOperation(dates, bounds), false);
  });

  test("ends at the store's midnight", () => {
    // 23:30 UTC on the 20th is the 21st in Paris: tomorrow's departure.
    assert.equal(
      isTodayOperation({ ...dates, startDate: new Date("2026-11-20T23:30:00Z") }, bounds),
      false,
    );
    assert.equal(
      isTodayOperation({ ...dates, startDate: new Date("2026-11-19T23:00:00Z") }, bounds),
      true,
    );
  });
});
