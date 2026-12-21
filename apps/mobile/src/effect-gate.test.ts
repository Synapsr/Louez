import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EffectGate } from "./effect-gate";

describe("EffectGate", () => {
  it("lets a navigation through once per lock id", () => {
    const gate = new EffectGate();
    assert.equal(gate.claim("https://a.test/x", 7), true);
    assert.equal(gate.claim("https://a.test/x", 7), false);
    assert.equal(gate.claim("https://a.test/x", 8), true);
  });

  it("treats the same URL as the same navigation within the window", () => {
    let now = 0;
    const gate = new EffectGate(1000, () => now);
    assert.equal(gate.claim("https://a.test/x"), true);
    now = 500;
    assert.equal(gate.claim("https://a.test/x"), false);
    assert.equal(gate.claim("https://a.test/y"), true);
    now = 1600;
    assert.equal(gate.claim("https://a.test/x"), true);
  });
});
