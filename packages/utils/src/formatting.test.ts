import assert from "node:assert/strict";
import { test } from "node:test";

import { formatCurrency, formatCurrencyForSms, formatNumber, formatPercent } from "./formatting";

test("formats numbers in the caller locale", () => {
  assert.equal(formatNumber(1234.5, 1, "de-DE"), "1.234,5");
});

test("formats currencies in the caller locale instead of the currency default", () => {
  assert.equal(formatCurrency(1234.5, "EUR", "de-DE"), "1.234,50 €");
});

test("uses the caller locale across the remaining public formatters", () => {
  assert.deepEqual(
    [formatCurrencyForSms(1234.5, "EUR", "de-DE"), formatPercent(12.5, "de-DE")],
    ["1.234,50 euros", "12,5 %"],
  );
});
