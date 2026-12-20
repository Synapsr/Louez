import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isKeyboardHeightVisible } from "./keyboard";

describe("isKeyboardHeightVisible", () => {
  it("is true only for a positive finite height", () => {
    assert.equal(isKeyboardHeightVisible(301), true);
    assert.equal(isKeyboardHeightVisible(0.5), true);
  });

  it("ignores zero-height rotation events and missing heights", () => {
    assert.equal(isKeyboardHeightVisible(0), false);
    assert.equal(isKeyboardHeightVisible(-10), false);
    assert.equal(isKeyboardHeightVisible(undefined), false);
    assert.equal(isKeyboardHeightVisible(null), false);
    assert.equal(isKeyboardHeightVisible(Number.NaN), false);
  });
});
