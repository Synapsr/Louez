import assert from "node:assert/strict";
import { test } from "node:test";

import { formatPartnerRule } from "./util.partner-rule";

// The commission rule in words, its fixed amount in the store's currency and
// the page's format locale, not the currency's home locale.

const t = (key: "rule.percent" | "rule.fixed", values: { value: string }) =>
  key === "rule.percent" ? `${values.value} % of the rental` : `${values.value} per booking`;
/** Intl spaces made plain, to compare as read. */
const plain = (text: string) => text.replace(/\s/g, " ");

test("a fixed amount reads in the given format locale and currency", () => {
  assert.equal(
    formatPartnerRule({ type: "fixed", value: 5 }, "USD", t, "en-US"),
    "$5.00 per booking",
  );
  assert.equal(
    plain(formatPartnerRule({ type: "fixed", value: 5 }, "EUR", t, "nl-NL")),
    "€ 5,00 per booking",
  );
  assert.equal(
    plain(formatPartnerRule({ type: "fixed", value: 1234.5 }, "USD", t, "nl-NL")),
    "US$ 1.234,50 per booking",
  );
});

test("a percentage is not a currency amount", () => {
  assert.equal(
    formatPartnerRule({ type: "percent", value: 10 }, "USD", t, "en-US"),
    "10 % of the rental",
  );
});
