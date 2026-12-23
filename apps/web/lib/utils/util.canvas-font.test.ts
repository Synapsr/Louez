import assert from "node:assert/strict";
import { test } from "node:test";

import { canvasFont } from "@/lib/utils/util.canvas-font";

test("a canvas font carries style, weight, size and family, in the shorthand's order", () => {
  assert.equal(
    canvasFont({
      fontStyle: "normal",
      fontWeight: "500",
      fontSize: "14px",
      fontFamily: '"Inter Variable", ui-sans-serif, sans-serif',
    }),
    'normal 500 14px "Inter Variable", ui-sans-serif, sans-serif',
  );
});

test("a font variant never reaches the canvas, which would refuse the whole font", () => {
  // As a `tabular-nums` element computes it: the variant sits on the style, not in the parts.
  const style = {
    fontStyle: "italic",
    fontWeight: "400",
    fontSize: "13px",
    fontFamily: "Inter",
    fontVariant: "tabular-nums",
    fontVariantNumeric: "tabular-nums",
    font: "italic tabular-nums 400 13px / 20px Inter",
  };
  const font = canvasFont(style);
  assert.equal(font, "italic 400 13px Inter");
  assert.ok(!/tabular-nums|small-caps|\//.test(font), font);
});

test("missing parts fall back to a font the canvas still accepts", () => {
  assert.equal(
    canvasFont({ fontStyle: "", fontWeight: "", fontSize: "", fontFamily: "" }),
    "16px sans-serif",
  );
});
