import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { isTodayOperation, storeTodayBounds } from "./util.reservation-period";

describe("storeTodayBounds", () => {
  test("reads today on the store's clock, not the server's", () => {
    // 23:30 UTC on the 20th is already the 21st in Paris.
    const bounds = storeTodayBounds(new Date("2026-11-20T23:30:00Z"), "Europe/Paris");
    assert.deepEqual(bounds, {
      start: new Date("2026-11-20T23:00:00Z"),
      end: new Date("2026-11-21T23:00:00Z"),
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
