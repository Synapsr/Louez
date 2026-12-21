import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PALETTES, readPageBackground } from "./theme";

describe("readPageBackground", () => {
  it("keeps hex colours, opaque", () => {
    assert.equal(readPageBackground("#FFFFFF"), "#ffffff");
    assert.equal(readPageBackground(" #161513 "), "#161513");
    assert.equal(readPageBackground("#16151380"), "#161513");
    assert.equal(readPageBackground("#fffa"), "#fff");
  });

  it("keeps rgb() and rgba() as opaque rgb()", () => {
    assert.equal(readPageBackground("rgb(249, 248, 246)"), "rgb(249, 248, 246)");
    assert.equal(readPageBackground("rgba(22, 21, 19, 0.5)"), "rgb(22, 21, 19)");
    assert.equal(readPageBackground("rgb(22 21 19 / 50%)"), "rgb(22, 21, 19)");
  });

  it("refuses what React Native would draw differently, or not at all", () => {
    for (const value of [
      "",
      null,
      undefined,
      "oklch(0.98 0 0)",
      "white",
      "rgb(300, 0, 0)",
      "url(x)",
      "#12345",
      "var(--background)",
    ]) {
      assert.equal(readPageBackground(value), null, String(value));
    }
  });
});

describe("palettes", () => {
  it("draws the active tab in ink and the rest in stone, as the web's tab bar", () => {
    assert.equal(PALETTES.light.accent, "#100e0b");
    assert.equal(PALETTES.dark.accent, "#f3f1ed");
    assert.equal(PALETTES.light.textMuted, "#6e6b68");
    assert.equal(PALETTES.dark.textMuted, "#a8a49e");
  });

  it("keeps Outremer for the notification count, white on it in both modes", () => {
    assert.equal(PALETTES.light.badge, "#4435f8");
    assert.equal(PALETTES.dark.badge, "#5d6aff");
    assert.equal(PALETTES.light.onBadge, "#ffffff");
    assert.equal(PALETTES.dark.onBadge, "#ffffff");
  });
});
