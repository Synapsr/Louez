import assert from "node:assert/strict";
import { test } from "node:test";

import { sharedCurrencyOf } from "./util.multi-store-currency";

test("stores in one currency share it", () => {
  assert.equal(sharedCurrencyOf(["USD", "USD"]), "USD");
  assert.equal(sharedCurrencyOf(["EUR"]), "EUR");
});

test("stores in several currencies, or none, have no shared currency", () => {
  assert.equal(sharedCurrencyOf(["EUR", "USD"]), null);
  assert.equal(sharedCurrencyOf([]), null);
});
