import assert from "node:assert/strict";
import { test } from "node:test";

import { getContrastForeground } from "@/lib/theme/util.store-theme";

import { getContrastColor, getContrastColorHex } from "./colors";

// The editor's sketch, the e-mails and the PDFs paint text on the store colour
// as the storefront does: white whenever it reaches 3:1.

test("the presets green, orange and teal keep white text, as on the storefront", () => {
  for (const preset of ["#16a34a", "#ea580c", "#0d9488"]) {
    assert.equal(getContrastColor(preset), "white", preset);
    assert.equal(getContrastColorHex(preset), "#ffffff", preset);
    assert.equal(getContrastForeground(preset), getContrastForeground("#000000"), preset);
  }
});

test("bright colours take black text", () => {
  for (const colour of ["#facc15", "#ffffff", "#FFF", "a3e635"]) {
    assert.equal(getContrastColor(colour), "black", colour);
  }
});

test("each colour gets the storefront's choice", () => {
  for (const colour of ["#16a34a", "#facc15", "#548a68", "#e0559b", "#7724eb", "#22d3ee"]) {
    const storefrontLight = getContrastForeground(colour) === getContrastForeground("#000000");
    assert.equal(getContrastColor(colour) === "white", storefrontLight, colour);
  }
});
