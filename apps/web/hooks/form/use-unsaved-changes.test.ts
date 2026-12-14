import assert from "node:assert/strict";
import { test } from "node:test";

import { countChangedValues } from "./use-unsaved-changes";

// A setting put back as it was is no change; each top-level setting counts once.

const saved = {
  automaticExtensions: true,
  maxExtensionDays: null,
  cancellationPolicy: { enabled: false, tiers: [{ hours: 24, percent: 50 }] },
};

test("nothing changed, or changed and put back", () => {
  assert.equal(countChangedValues(structuredClone(saved), saved), 0);
});

test("one switch turned off counts one change", () => {
  assert.equal(countChangedValues({ ...saved, automaticExtensions: false }, saved), 1);
});

test("a nested edit counts its setting once", () => {
  const values = {
    ...saved,
    maxExtensionDays: 7,
    cancellationPolicy: { enabled: true, tiers: [{ hours: 48, percent: 50 }] },
  };
  assert.equal(countChangedValues(values, saved), 2);
});
