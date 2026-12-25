import assert from "node:assert/strict";
import { test } from "node:test";

import { getSampleAmount } from "./util.sample-amount";

test("a sample price is believable in the store's currency", () => {
  assert.equal(getSampleAmount(18, "EUR"), 18);
  assert.equal(getSampleAmount(18, "JPY"), 3600);
  assert.equal(getSampleAmount(18, "CNY"), 180);
  assert.equal(getSampleAmount(18, "VND"), 540_000);
});

test("a currency Louez does not know keeps the amount", () => {
  assert.equal(getSampleAmount(18, "XXX"), 18);
});
