import assert from "node:assert/strict";
import { test } from "node:test";

import { formatListQuantity } from "./util.product-list";

test("a tracked product with units out of service shows in service / total", () => {
  assert.equal(formatListQuantity({ quantity: 12, unitsInService: 11 }), "11/12");
  assert.equal(formatListQuantity({ quantity: 3, unitsInService: 0 }), "0/3");
});

test("every unit in service, or no unit tracking, shows the count alone", () => {
  assert.equal(formatListQuantity({ quantity: 12, unitsInService: 12 }), "12");
  assert.equal(formatListQuantity({ quantity: 3, unitsInService: null }), "3");
  assert.equal(formatListQuantity({ quantity: 40 }), "40");
});
