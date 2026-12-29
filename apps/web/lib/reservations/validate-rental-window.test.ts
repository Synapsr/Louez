import assert from "node:assert/strict";
import { test } from "node:test";

import type { StoreSettings } from "@louez/types";

import {
  getRentalWindow,
  validateRentalDuration,
  validateRentalWindow,
} from "./validate-rental-window";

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

// 9:00 on 3 June to 18:00 on 5 June in Los Angeles.
const window = getRentalWindow([
  { startDate: "2030-06-03T16:00:00.000Z", endDate: "2030-06-06T01:00:00.000Z" },
]);
const now = new Date("2030-06-01T12:00:00Z");

test("the period spans the earliest start and the latest end of the lines", () => {
  assert.deepEqual(
    getRentalWindow([
      { startDate: "2030-06-04T16:00:00.000Z", endDate: "2030-06-06T01:00:00.000Z" },
      { startDate: "2030-06-03T16:00:00.000Z", endDate: "2030-06-05T01:00:00.000Z" },
    ]),
    window,
  );
});

test("opening hours are read on the store's clock", () => {
  assert.deepEqual(validateRentalWindow({ window, settings: store(LOS_ANGELES), now }), {
    ok: true,
  });
  // The same moments close a Paris store: 18:00 there, then 3:00 at night.
  const inParis = validateRentalWindow({
    window,
    settings: store("Europe/Paris"),
    now,
  });
  assert.ok(!inParis.ok);
  assert.equal(inParis.error, "errors.businessHoursViolation");
});

test("the advance notice counts from now to the store's opening", () => {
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
  // The compact form for the phone assistant, the minutes to say it in words.
  assert.equal(late.params?.duration, "1d");
  assert.equal(late.params?.durationMinutes, 24 * 60);
  assert.equal(late.params?.advanceNoticeMinutes, 24 * 60);
});

test("the duration limits give their compact form and their minutes", () => {
  const validate = (limits: Pick<StoreSettings, "minRentalMinutes" | "maxRentalMinutes">) =>
    validateRentalDuration({
      window,
      settings: { ...store(LOS_ANGELES), ...limits },
      hasDurationProduct: true,
    });
  assert.deepEqual(validate({ minRentalMinutes: 3 * 24 * 60 }), {
    ok: false,
    error: "errors.minRentalDurationViolation",
    params: { duration: "3d", durationMinutes: 3 * 24 * 60 },
  });
  assert.deepEqual(validate({ minRentalMinutes: 60, maxRentalMinutes: 24 * 60 }), {
    ok: false,
    error: "errors.maxRentalDurationViolation",
    params: { duration: "1d", durationMinutes: 24 * 60 },
  });
  assert.deepEqual(validate({ minRentalMinutes: 60, maxRentalMinutes: 3 * 24 * 60 }), { ok: true });
});
