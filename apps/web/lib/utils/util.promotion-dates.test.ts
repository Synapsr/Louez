import assert from "node:assert/strict";
import { test } from "node:test";

import { promotionDayToDate } from "./util.promotion-dates";

test("a calendar day becomes local midnight", () => {
  const date = promotionDayToDate("2026-03-29");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 2);
  assert.equal(date.getDate(), 29);
  assert.equal(date.getHours(), 0);
});
