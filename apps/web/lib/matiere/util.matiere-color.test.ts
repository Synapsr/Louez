import assert from "node:assert/strict";
import { test } from "node:test";

import { fallbackColor, hexToOklab } from "./util.matiere-color";

test("a colour goes to Oklab: white at lightness 1, black at 0, grey without chroma", () => {
  const [whiteL, whiteA, whiteB] = hexToOklab("#ffffff");
  assert.ok(Math.abs(whiteL - 1) < 1e-4 && Math.abs(whiteA) < 1e-4 && Math.abs(whiteB) < 1e-4);
  assert.deepEqual(hexToOklab("#000"), [0, 0, 0]);
  const [, greyA, greyB] = hexToOklab("#777777");
  assert.ok(Math.abs(greyA) < 1e-4 && Math.abs(greyB) < 1e-4);
});

test("the fallback colour is the palette's weighted mean, in Oklab", () => {
  assert.equal(fallbackColor(["#5a3fcf"]), "#5a3fcf");
  assert.equal(fallbackColor(["#000000", "#ffffff"], [1, 0]), "#000000");
  assert.equal(fallbackColor(["#000000", "#ffffff"]), "#636363");
});
