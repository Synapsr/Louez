import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  SIGNATURE_EXPORT_SIZE,
  SIGNATURE_PAD_ASPECT_CLASS,
  drawStrokes,
  hasInk,
  normalizePoint,
  strokeWidthFor,
  type SignatureContext,
  type SignatureStroke,
} from "./util.signature-strokes";

/** A context that records what is drawn, in its own units. */
function recordingContext() {
  const calls: Array<[string, ...number[]]> = [];
  const context: SignatureContext & { calls: typeof calls } = {
    calls,
    lineCap: "butt",
    lineJoin: "miter",
    lineWidth: 0,
    strokeStyle: "",
    fillStyle: "",
    beginPath: () => calls.push(["beginPath"]),
    moveTo: (x, y) => calls.push(["moveTo", x, y]),
    lineTo: (x, y) => calls.push(["lineTo", x, y]),
    arc: (x, y, radius) => calls.push(["arc", x, y, radius]),
    stroke: () => calls.push(["stroke"]),
    fill: () => calls.push(["fill"]),
    clearRect: (x, y, width, height) => calls.push(["clearRect", x, y, width, height]),
  };
  return context;
}

const pad = (width: number) => ({ left: 10, top: 20, width, height: width / 3 });

describe("signature strokes", () => {
  test("a pointer's position is normalized to the pad and kept inside it", () => {
    assert.deepEqual(normalizePoint(160, 70, pad(300)), { x: 0.5, y: 0.5 });
    assert.deepEqual(normalizePoint(10, 20, pad(300)), { x: 0, y: 0 });
    assert.deepEqual(normalizePoint(-40, 500, pad(300)), { x: 0, y: 1 });
    assert.deepEqual(normalizePoint(5, 5, { left: 0, top: 0, width: 0, height: 0 }), {
      x: 0,
      y: 0,
    });
  });

  test("a resize or a rotation redraws the strokes at the same proportions", () => {
    // Drawn on a phone in portrait, 300 wide, then redrawn on a tablet, 1200 wide.
    const drawnAt = pad(300);
    const stroke: SignatureStroke = [
      normalizePoint(40, 30, drawnAt),
      normalizePoint(160, 70, drawnAt),
      normalizePoint(250, 110, drawnAt),
    ];
    const small = recordingContext();
    const large = recordingContext();
    drawStrokes(small, [stroke], { width: 300, height: 100 }, "#000");
    drawStrokes(large, [stroke], { width: 1200, height: 400 }, "#000");

    const points = (context: ReturnType<typeof recordingContext>) =>
      context.calls.filter(([name]) => name === "moveTo" || name === "lineTo");
    const scaled = points(small).map(([name, x = 0, y = 0]) => [name, x * 4, y * 4]);
    assert.deepEqual(points(large), scaled);
    assert.equal(large.lineWidth, small.lineWidth * 4, "the pen scales with the pad");
  });

  test("drawing clears the surface first and draws a single point as a dot", () => {
    const context = recordingContext();
    drawStrokes(context, [[{ x: 0.5, y: 0.5 }], []], { width: 600, height: 200 }, "#111");
    assert.deepEqual(context.calls[0], ["clearRect", 0, 0, 600, 200]);
    assert.deepEqual(context.calls.slice(1), [
      ["beginPath"],
      ["arc", 300, 100, strokeWidthFor(600) / 2],
      ["fill"],
    ]);
    assert.equal(context.strokeStyle, "#111");
  });

  test("a pad with nothing drawn holds no ink", () => {
    assert.equal(hasInk([]), false);
    assert.equal(hasInk([[]]), false);
    assert.equal(hasInk([[], [{ x: 0.1, y: 0.2 }]]), true);
  });

  test("the exported image has the pad's ratio, whatever the device", () => {
    const [, width, height] = /^aspect-\[(\d+)\/(\d+)\]$/.exec(SIGNATURE_PAD_ASPECT_CLASS) ?? [];
    assert.equal(
      SIGNATURE_EXPORT_SIZE.width / SIGNATURE_EXPORT_SIZE.height,
      Number(width) / Number(height),
    );
  });
});
