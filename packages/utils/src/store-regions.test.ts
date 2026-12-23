import assert from "node:assert/strict";
import { test } from "node:test";

import { THREE_DECIMAL_CURRENCIES } from "./billing-money";
import { SUPPORTED_COUNTRIES } from "./countries";
import { SUPPORTED_CURRENCY_CODES } from "./currencies";
import { storeRegions } from "./store-regions";

test("a self-hosted instance leaves no country and no currency out", () => {
  const { countries, currencies } = storeRegions({ cloud: false });
  assert.deepEqual(countries, SUPPORTED_COUNTRIES);
  assert.deepEqual(currencies, SUPPORTED_CURRENCY_CODES);
});

test("Louez Cloud keeps its own list", () => {
  const { countries, currencies } = storeRegions({ cloud: true });
  assert.equal(countries.length, 60);
  assert.equal(currencies.length, 39);
  const codes = countries.map(({ code }) => code);
  for (const code of ["FR", "IN", "SK", "DZ", "KE"]) assert.ok(codes.includes(code), code);
  assert.ok(!codes.includes("RU"));
});

test("every country is listed once, with a time zone the runtime knows", () => {
  assert.equal(
    new Set(SUPPORTED_COUNTRIES.map(({ code }) => code)).size,
    SUPPORTED_COUNTRIES.length,
  );
  for (const { code, timezone } of SUPPORTED_COUNTRIES) {
    assert.match(code, /^[A-Z]{2}$/);
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: timezone }), code);
  }
});

test("the territories whose companies are registered in France are France", () => {
  const codes = SUPPORTED_COUNTRIES.map(({ code }) => code);
  for (const code of ["GF", "GP", "MQ", "RE", "YT", "BL", "MF", "PM"]) {
    assert.ok(!codes.includes(code), code);
  }
});

test("every currency is listed once, and Louez Cloud offers none its billing cannot carry", () => {
  assert.equal(new Set(SUPPORTED_CURRENCY_CODES).size, SUPPORTED_CURRENCY_CODES.length);
  assert.ok(SUPPORTED_CURRENCY_CODES.includes("TND"));
  for (const code of storeRegions({ cloud: true }).currencies) {
    assert.ok(!THREE_DECIMAL_CURRENCIES.has(code), code);
  }
});
