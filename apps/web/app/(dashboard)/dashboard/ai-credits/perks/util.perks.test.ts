import assert from "node:assert/strict";
import { test } from "node:test";

import { hexToOklch } from "@/lib/theme/util.store-theme";

import { readableInkOn, relativeLuminance, storeColorVariables, storeInitial } from "./util.perks";

const DARK_INK = "oklch(0 0 0)";
const LIGHT_INK = "oklch(1 0 0)";

test("relativeLuminance follows WCAG on the extremes and rejects non-hex", () => {
  assert.equal(relativeLuminance("#000"), 0);
  assert.equal(relativeLuminance("#ffffff"), 1);
  assert.ok(Math.abs((relativeLuminance("#808080") ?? 0) - 0.2159) < 0.001);
  assert.equal(relativeLuminance("pink"), null);
});

test("readableInkOn picks the black ink on light store colours", () => {
  for (const color of ["#FFE066", "#7DD3FC", "#FFFFFF"]) {
    const result = readableInkOn(color);
    assert.equal(result?.ink, DARK_INK, color);
    assert.ok((result?.ratio ?? 0) >= 4.5, `${color}: ${result?.ratio}`);
  }
});

test("readableInkOn picks the white ink on dark store colours", () => {
  for (const color of ["#1E3A8A", "#3B1F1A", "#0066FF"]) {
    const result = readableInkOn(color);
    assert.equal(result?.ink, LIGHT_INK, color);
    assert.ok((result?.ratio ?? 0) >= 4.5, `${color}: ${result?.ratio}`);
  }
});

test("readableInkOn takes the stronger ink where the storefront's luma rule keeps white", () => {
  // Mid pink: luma 0.55 keeps white (3.1:1); black reads 6.7:1.
  const result = readableInkOn("#FF4F8B");
  assert.equal(result?.ink, DARK_INK);
  assert.ok((result?.ratio ?? 0) > 6);
});

test("readableInkOn always reaches at least 4.5:1 with the better of the two inks", () => {
  for (let value = 0; value <= 255; value += 1) {
    const hex = `#${value.toString(16).padStart(2, "0").repeat(3)}`;
    assert.ok((readableInkOn(hex)?.ratio ?? 0) >= 4.5, hex);
  }
});

test("storeColorVariables wears the store colour, and falls back on a broken one", () => {
  assert.deepEqual(storeColorVariables("#1E3A8A"), {
    "--primary": hexToOklch("#1E3A8A"),
    "--primary-foreground": LIGHT_INK,
    "--ring": hexToOklch("#1E3A8A"),
  });
  assert.equal(storeColorVariables("not-a-colour")["--primary"], hexToOklch("#0066FF"));
});

test("storeInitial takes the first letter, accented ones included", () => {
  assert.equal(storeInitial("  maison Pointure"), "M");
  assert.equal(storeInitial("équipement"), "É");
  assert.equal(storeInitial(""), "");
});
