import assert from "node:assert/strict";
import { test } from "node:test";

import { formatRentalPeriod, formatStoreDate } from "@/lib/utils/store-date";

const SAMPLE_DATE = new Date("2026-08-27T09:00:00.000Z");

test("localizes the connector between a store date and time", () => {
  assert.deepEqual(
    [
      formatStoreDate(SAMPLE_DATE, "UTC", "SHORT_DATETIME", "de"),
      formatStoreDate(SAMPLE_DATE, "UTC", "SHORT_DATETIME", "fr"),
    ],
    ["Do. 27 Aug. um 09:00", "jeu. 27 août à 09:00"],
  );
});

test("CJK dates follow local year/month/day ordering and store timezone", () => {
  const instant = new Date("2026-08-26T23:00:00.000Z");
  for (const locale of ["zh", "ja", "ko"]) {
    const value = formatStoreDate(instant, "Asia/Tokyo", "MEDIUM_DATE", locale);
    assert.ok(value.indexOf("2026") < value.indexOf("8"), value);
    assert.ok(value.includes("27"), value);
    assert.equal(formatStoreDate(instant, "Asia/Tokyo", "TIME_ONLY", locale), "08:00");
  }
});

test("English reads the month first and a 12-hour clock", () => {
  const pickup = new Date("2027-07-04T16:00:00.000Z");
  const tz = "America/Los_Angeles";
  assert.deepEqual(
    [
      formatStoreDate(pickup, tz, "SHORT_DATETIME", "en"),
      formatStoreDate(pickup, tz, "WEEKDAY_DATE", "en"),
      formatStoreDate(new Date("2027-07-04T21:00:00.000Z"), tz, "TIME_ONLY", "en"),
    ],
    ["Sun, Jul 4 at 9:00 AM", "Sun, Jul 4", "2:00 PM"],
  );
});

test("a rental period in English reads month first", () => {
  const now = new Date("2027-07-03T16:41:00.000Z");
  const options = { timezone: "UTC", locale: "en", now };
  assert.equal(
    formatRentalPeriod(
      new Date("2027-07-09T09:00:00Z"),
      new Date("2027-07-11T18:00:00Z"),
      options,
    ),
    "Jul 9–11",
  );
  assert.equal(
    formatRentalPeriod(new Date("2027-07-09T09:00:00Z"), new Date("2027-07-09T18:00:00Z"), options),
    "Jul 9 · 9:00 AM–6:00 PM",
  );
  assert.equal(
    formatRentalPeriod(new Date("2027-07-09T09:00:00Z"), new Date("2027-07-11T18:00:00Z"), {
      ...options,
      locale: "fr",
    }),
    "9–11 juil.",
  );
});

test("Portuguese is formatted the Brazilian way", () => {
  assert.equal(
    formatStoreDate(new Date("2027-02-07T12:00:00.000Z"), "UTC", "WEEKDAY_DATE", "pt"),
    "dom 7 fev",
  );
});
