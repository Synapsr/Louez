import assert from "node:assert/strict";
import { test } from "node:test";

import { chargeableMinor, fromDecimal, toDecimal } from "./amounts";
import { PROCESSOR_MANIFESTS } from "./manifests";

test("an amount is written with its currency's decimals, and read back", () => {
  for (const [minor, currency, written] of [
    [12_500, "EUR", "125.00"],
    [29, "EUR", "0.29"],
    [12_500, "JPY", "12500"],
    [12_340, "KWD", "12.340"],
  ] as const) {
    assert.equal(toDecimal(minor, currency), written);
    assert.equal(fromDecimal(written, currency), minor);
  }
  assert.equal(fromDecimal(1.15, "EUR"), 115);
});

test("a processor that takes no cents is asked for the whole units, never more", () => {
  const manifest = { ...PROCESSOR_MANIFESTS.mollie, wholeUnits: new Set(["HUF"]) };
  assert.equal(chargeableMinor(manifest, 125_099, "huf"), 125_000);
  assert.equal(chargeableMinor(manifest, 125_099, "EUR"), 125_099);
});
