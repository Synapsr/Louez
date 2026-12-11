import assert from "node:assert/strict";
import { test } from "node:test";

import { linesAtFault } from "./reservation-failure";

// A failure is put on the lines of the products it names, and on every line
// when it names none.

const lines = [
  { productId: "bike", mode: "pickup_only" },
  { productId: "stage", mode: "delivery_only" },
  { productId: "chairs", mode: "optional" },
];

test("a conflict is put on the products to pick up and to deliver, never on the others", () => {
  assert.deepEqual(
    linesAtFault(lines, {
      code: "delivery_mode_conflict",
      pickupOnlyProductIds: ["bike"],
      deliveryOnlyProductIds: ["stage"],
    }).map((line) => line.productId),
    ["bike", "stage"],
  );
});

test("a refusal is put on the products it names", () => {
  assert.deepEqual(
    linesAtFault(lines, { code: "delivery_mode_refused", productIds: ["stage"] }).map(
      (line) => line.productId,
    ),
    ["stage"],
  );
});

test("a failure naming no line of the booking is put on every line", () => {
  assert.equal(linesAtFault(lines, undefined).length, 3);
  assert.equal(
    linesAtFault(lines, { code: "delivery_mode_refused", productIds: ["tent"] }).length,
    3,
  );
  assert.equal(linesAtFault(lines, { code: "checkout_fields_invalid", issues: [] }).length, 3);
});
