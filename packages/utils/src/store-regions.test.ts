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
  assert.equal(countries.length, 48);
  assert.equal(currencies.length, 35);
  const codes = countries.map(({ code }) => code);
  assert.ok(codes.includes("FR") && codes.includes("IN"));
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

test("no currency Louez cannot count is offered", () => {
  assert.equal(new Set(SUPPORTED_CURRENCY_CODES).size, SUPPORTED_CURRENCY_CODES.length);
  for (const code of SUPPORTED_CURRENCY_CODES) {
    assert.ok(!THREE_DECIMAL_CURRENCIES.has(code), code);
  }
});
