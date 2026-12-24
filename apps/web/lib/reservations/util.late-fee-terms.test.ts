import assert from "node:assert/strict";
import { test } from "node:test";

import { formatGracePeriod, formatLateDuration, lateFeeTerms } from "./util.late-fee-terms";

const plain = (text: string) => text.replace(/[  ]/g, " ");

test("a lateness reads in days and hours, its minutes only under a day", () => {
  assert.equal(plain(formatLateDuration(27 * 60 + 12, "fr-FR")), "1 j 3 h");
  assert.equal(plain(formatLateDuration(135, "fr-FR")), "2 h 15 min");
  assert.equal(plain(formatLateDuration(45, "fr-FR")), "45 min");
  assert.equal(plain(formatLateDuration(48 * 60, "fr-FR")), "2 j");
  assert.equal(plain(formatGracePeriod(60, "en-US")), "1 hour");
});

const words = {
  t: (key: string, values?: Record<string, string>) =>
    `${key}${values ? `(${Object.values(values).join()})` : ""}`,
  money: (amount: number) => `${amount} EUR`,
  locale: "en-US",
};

test("a rule reads as its price, then its grace period and its cap when it has them", () => {
  assert.deepEqual(
    lateFeeTerms(
      { method: "fixed_per_day", amount: "15.00", graceMinutes: 30, cap: "100.00" },
      words,
    ),
    ["terms.dailyAmount(15 EUR)", "terms.grace(30 minutes)", "terms.cap(100 EUR)"],
  );
  assert.deepEqual(
    lateFeeTerms({ method: "rental_rate", amount: null, graceMinutes: 0, cap: null }, words),
    ["terms.rentalRate"],
  );
});
