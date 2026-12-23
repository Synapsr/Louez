import assert from "node:assert/strict";
import { test } from "node:test";

import type { StoreSettings } from "@louez/types";

import { getRentalWindow, validateRentalWindow } from "./validate-rental-window";

// What the storefront lets through, on the clock of the store and not of the
// server: a store in Los Angeles open from 9:00 to 18:00.

const LOS_ANGELES = "America/Los_Angeles";
const openDay = { isOpen: true, ranges: [{ openTime: "09:00", closeTime: "18:00" }] };

const store = (timezone: string, advanceNoticeMinutes = 0): StoreSettings => ({
  reservationMode: "request",
  advanceNoticeMinutes,
  timezone,
  businessHours: {
    enabled: true,
    schedule: {
      0: openDay,
      1: openDay,
      2: openDay,
      3: openDay,
      4: openDay,
      5: openDay,
      6: openDay,
    },
    closurePeriods: [],
  },
});

const items = [{ startDate: "2030-06-03T09:00:00", endDate: "2030-06-05T18:00:00" }];
const now = new Date("2030-06-01T12:00:00Z");

test("dates without an offset are the store's", () => {
  assert.deepEqual(getRentalWindow(items, LOS_ANGELES), {
    start: new Date("2030-06-03T16:00:00Z"),
    end: new Date("2030-06-06T01:00:00Z"),
  });
  assert.deepEqual(getRentalWindow(items, "Europe/Paris"), {
    start: new Date("2030-06-03T07:00:00Z"),
    end: new Date("2030-06-05T16:00:00Z"),
  });
});

test("dates with an offset keep their moment, whatever the store", () => {
  const exact = [{ startDate: "2030-06-03T16:00:00.000Z", endDate: "2030-06-05T18:00:00-07:00" }];
  assert.deepEqual(getRentalWindow(exact, "Europe/Paris"), getRentalWindow(items, LOS_ANGELES));
});

test("opening hours are read on the store's clock", () => {
  const nineInLosAngeles = getRentalWindow(items, LOS_ANGELES);
  assert.deepEqual(
    validateRentalWindow({ window: nineInLosAngeles, settings: store(LOS_ANGELES), now }),
    { ok: true },
  );
  // The same moments close a Paris store: 18:00 there, then 3:00 at night.
  const inParis = validateRentalWindow({
    window: nineInLosAngeles,
    settings: store("Europe/Paris"),
    now,
  });
  assert.ok(!inParis.ok);
  assert.equal(inParis.error, "errors.businessHoursViolation");
});

test("the advance notice counts from now to the store's opening", () => {
  const window = getRentalWindow(items, LOS_ANGELES);
  const validate = (hoursBefore: number) =>
    validateRentalWindow({
      window,
      settings: store(LOS_ANGELES, 24 * 60),
      now: new Date(window.start.getTime() - hoursBefore * 60 * 60 * 1000),
    });
  assert.deepEqual(validate(25), { ok: true });
  const late = validate(23);
  assert.ok(!late.ok);
  assert.equal(late.error, "errors.advanceNoticeViolation");
});
