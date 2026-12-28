import assert from "node:assert/strict";
import { test } from "node:test";

import { keptAfterRefunds } from "./util.kept-late-fees";

test("a refund gives back what was not kept for late fees first, then the last fee kept", () => {
  // 30 captured, 12 then 8 kept for late fees.
  assert.deepEqual(keptAfterRefunds(30, [12, 8]), [12, 8]);
  assert.deepEqual(keptAfterRefunds(20, [12, 8]), [12, 8]);
  assert.deepEqual(keptAfterRefunds(15, [12, 8]), [12, 3]);
  assert.deepEqual(keptAfterRefunds(5, [12, 8]), [5, 0]);
  assert.deepEqual(keptAfterRefunds(-1, [12, 8]), [0, 0]);
  assert.deepEqual(keptAfterRefunds(10, []), []);
});
