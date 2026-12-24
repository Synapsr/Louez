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

test("a date reads the store's time whatever the runtime's own clock changes", (t) => {
  const zone = process.env.TZ;
  t.after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  // 02:30 in Tokyo on 8 March 2026, a time New York skips that day.
  const night = new Date("2026-03-07T17:30:00Z");
  for (const runtime of ["UTC", "America/New_York", "Asia/Tokyo"]) {
    process.env.TZ = runtime;
    assert.equal(
      formatStoreDate(night, "Asia/Tokyo", "yyyy-MM-dd HH:mm xxx", "fr"),
      "2026-03-08 02:30 +09:00",
      runtime,
    );
  }
});

test("an unknown time zone reads as UTC", () => {
  assert.equal(formatStoreDate(SAMPLE_DATE, "Mars/Olympus", "TIME_ONLY", "fr"), "09:00");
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
    formatRentalPeriod(new Date("2027-07-09T09:00:00Z"), new Date("2027-07-11T18:00:00Z"), options),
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

// 23:30 UTC on Wednesday 26 August is already Thursday 27 in Tokyo: every
// reading below is the store's day, not the server's.
const TOKYO_MORNING = new Date("2026-08-26T23:30:00.000Z");
const WEEKDAY_PRESETS = [
  "FULL_DATETIME",
  "SHORT_DATETIME_WITH_YEAR",
  "SHORT_DATETIME",
  "FULL_DATE",
  "WEEKDAY_DATE_WITH_YEAR",
] as const;

test("a period's dates read their day of the week in every regional format", () => {
  const read = (locale: string) =>
    WEEKDAY_PRESETS.map((preset) => formatStoreDate(TOKYO_MORNING, "Asia/Tokyo", preset, locale));

  assert.deepEqual(read("fr"), [
    "jeudi 27 août 2026 à 08:30",
    "jeu. 27 août 2026 à 08:30",
    "jeu. 27 août à 08:30",
    "jeudi 27 août 2026",
    "jeu. 27 août 2026",
  ]);
  assert.deepEqual(read("en-GB"), [
    "Thursday 27 August 2026 at 08:30",
    "Thu 27 Aug 2026 at 08:30",
    "Thu 27 Aug at 08:30",
    "Thursday 27 August 2026",
    "Thu 27 Aug 2026",
  ]);
  assert.deepEqual(read("en-US"), [
    "Thursday, August 27, 2026 at 8:30 AM",
    "Thu, Aug 27, 2026 at 8:30 AM",
    "Thu, Aug 27 at 8:30 AM",
    "Thursday, August 27, 2026",
    "Thu, Aug 27, 2026",
  ]);
  assert.deepEqual(read("pt-BR"), [
    "quinta-feira 27 agosto 2026 às 08:30",
    "qui 27 ago 2026 às 08:30",
    "qui 27 ago às 08:30",
    "quinta-feira 27 agosto 2026",
    "qui 27 ago 2026",
  ]);
  assert.deepEqual(read("de"), [
    "Donnerstag 27 August 2026 um 08:30",
    "Do. 27 Aug. 2026 um 08:30",
    "Do. 27 Aug. um 08:30",
    "Donnerstag 27 August 2026",
    "Do. 27 Aug. 2026",
  ]);
  assert.deepEqual(read("nl"), [
    "donderdag 27 augustus 2026 om 08:30",
    "don 27 aug. 2026 om 08:30",
    "don 27 aug. om 08:30",
    "donderdag 27 augustus 2026",
    "don 27 aug. 2026",
  ]);
});

test("CJK dates put the short day in brackets after the date, the short date-time included", () => {
  const read = (locale: string) =>
    WEEKDAY_PRESETS.map((preset) => formatStoreDate(TOKYO_MORNING, "Asia/Tokyo", preset, locale));

  assert.deepEqual(read("ja"), [
    "2026年8月27日木曜日 08:30",
    "2026/08/27 (木) 08:30",
    "08/27 (木) 08:30",
    "2026年8月27日木曜日",
    "2026/08/27 (木)",
  ]);
  assert.deepEqual(read("ko"), [
    "2026년 8월 27일 목요일 08:30",
    "2026.08.27 (목) 08:30",
    "08/27 (목) 08:30",
    "2026년 8월 27일 목요일",
    "2026.08.27 (목)",
  ]);
  assert.deepEqual(read("zh-CN"), [
    "2026年8月27日 星期四 08:30",
    "2026-08-27 (周四) 08:30",
    "08/27 (周四) 08:30",
    "2026年8月27日 星期四",
    "2026-08-27 (周四)",
  ]);
  // The short date-time reads as the short day does.
  assert.equal(formatStoreDate(TOKYO_MORNING, "Asia/Tokyo", "WEEKDAY_DATE", "ja"), "08/27 (木)");
});

test("the day of the week is the store's, across the date line", () => {
  assert.equal(
    formatStoreDate(TOKYO_MORNING, "UTC", "SHORT_DATETIME_WITH_YEAR", "en-GB"),
    "Wed 26 Aug 2026 at 23:30",
  );
  assert.equal(formatStoreDate(TOKYO_MORNING, "UTC", "SHORT_DATETIME", "ja"), "08/26 (水) 23:30");
});
