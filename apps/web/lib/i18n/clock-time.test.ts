import assert from "node:assert/strict";
import { test } from "node:test";

import { clockTimeOptions, splitDayPeriod } from "@/lib/i18n/clock-time";

const AT = (hour: number) => new Date(Date.UTC(2027, 6, 3, hour, 0));
const time = (locale: string, hour: number) =>
  new Intl.DateTimeFormat(locale, { ...clockTimeOptions(locale), timeZone: "UTC" }).format(
    AT(hour),
  );

test("a 12-hour clock drops the leading zero", () => {
  assert.equal(time("en", 14), "2:00 PM");
  assert.equal(time("en", 9), "9:00 AM");
});

test("a 24-hour clock keeps two digits", () => {
  assert.deepEqual(
    ["fr", "de", "es", "pt", "ja"].map((locale) => time(locale, 9)),
    ["09:00", "09:00", "09:00", "09:00", "09:00"],
  );
});

test("a narrow column sets the day period apart", () => {
  assert.deepEqual(splitDayPeriod(time("en", 22)), { time: "10:00", period: "PM" });
  assert.deepEqual(splitDayPeriod(time("ko", 9)), { time: "9:00", period: "오전" });
  assert.deepEqual(splitDayPeriod(time("fr", 9)), { time: "09:00", period: "" });
});
