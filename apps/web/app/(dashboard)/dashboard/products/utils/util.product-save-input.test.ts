import assert from "node:assert/strict";
import { test } from "node:test";

import { toProductSaveInput } from "./util.product-save-input";

// The product form sends a delivery mode only where it shows one: hidden, the
// server keeps what it holds, though the API changed it since the form loaded.

const product = { name: "Stage", price: "120.00", deliveryMode: "delivery_only" as const };

test("shown, the delivery mode chosen is sent", () => {
  assert.deepEqual(toProductSaveInput(product, true), product);
});

test("hidden, the delivery mode is left out, everything else sent", () => {
  const saved = toProductSaveInput(product, false);
  assert.ok(!("deliveryMode" in saved));
  assert.deepEqual(saved, { name: "Stage", price: "120.00" });
});
