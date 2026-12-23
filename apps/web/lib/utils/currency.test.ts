import assert from "node:assert/strict";
import { test } from "node:test";

import { SUPPORTED_COUNTRIES, SUPPORTED_CURRENCY_CODES, isSupportedCurrency } from "@louez/utils";

import { COUNTRY_DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "./currency";

test("the currency picker offers every currency a store may use, and only those", () => {
  assert.deepEqual(
    SUPPORTED_CURRENCIES.map((currency) => currency.code).sort(),
    [...SUPPORTED_CURRENCY_CODES].sort(),
  );
});

test("every country has a default currency Louez can count", () => {
  for (const { code } of SUPPORTED_COUNTRIES) {
    assert.ok(isSupportedCurrency(COUNTRY_DEFAULT_CURRENCY[code] ?? ""), code);
  }
});
