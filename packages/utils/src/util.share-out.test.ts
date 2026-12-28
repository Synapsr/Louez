import assert from "node:assert/strict";
import { test } from "node:test";

import { shareOut } from "./util.share-out";

test("the parts add up to the total, the units left going to the largest remainders", () => {
  assert.deepEqual(shareOut(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(shareOut(10, [1, 2]), [3, 7]);
  assert.deepEqual(shareOut(1, [40, 60]), [0, 1]);
  for (const total of [0, 1, 7, 999]) {
    const parts = shareOut(total, [3, 7, 11, 0]);
    assert.equal(
      parts.reduce((sum, part) => sum + part, 0),
      total,
    );
    assert.equal(parts[3], 0);
  }
});

test("no part is above its weight while the total is not above them all", () => {
  for (let total = 0; total <= 35; total += 1) {
    const weights = [1, 2, 13, 19];
    assert.ok(shareOut(total, weights).every((part, index) => part <= (weights[index] ?? 0)));
  }
});

test("without a weight that counts, the first takes it all", () => {
  assert.deepEqual(shareOut(5, [0, 0]), [5, 0]);
  assert.deepEqual(shareOut(5, []), []);
});
