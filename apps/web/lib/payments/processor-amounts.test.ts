import assert from "node:assert/strict";
import { test } from "node:test";

import { toDecimal } from "@louez/payments";
import { currencyMinorFactor, SUPPORTED_CURRENCY_CODES } from "@louez/utils";

// `@louez/payments` depends on nothing of Louez: its own decimals of a currency must stay
// those the rest of Louez counts amounts with.
test("a processor is asked for the amount Louez counts, in every currency", () => {
  for (const currency of SUPPORTED_CURRENCY_CODES) {
    assert.equal(Number(toDecimal(currencyMinorFactor(currency), currency)), 1, currency);
  }
});
