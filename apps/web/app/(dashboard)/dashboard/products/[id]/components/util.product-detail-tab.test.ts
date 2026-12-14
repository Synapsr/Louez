import assert from "node:assert/strict";
import { test } from "node:test";

import {
  productTabStorageKey,
  resolveProductDetailTab,
  tabFromHash,
} from "./util.product-detail-tab";

test("a tab named in the link wins over the remembered one", () => {
  assert.equal(resolveProductDetailTab("stock", "pricing"), "stock");
});

test("without a tab in the link, the remembered one opens", () => {
  assert.equal(resolveProductDetailTab(null, "pricing"), "pricing");
});

test("nothing remembered, or something unknown, opens Réservations", () => {
  assert.equal(resolveProductDetailTab(null, null), "reservations");
  assert.equal(resolveProductDetailTab(null, "history"), "reservations");
});

test("each product of each store has its own key", () => {
  assert.notEqual(productTabStorageKey("s1", "p1"), productTabStorageKey("s1", "p2"));
  assert.notEqual(productTabStorageKey("s1", "p1"), productTabStorageKey("s2", "p1"));
});

test("old fragments still name their tab", () => {
  assert.deepEqual(tabFromHash("#section-pricing"), { tab: "pricing", editingStock: false });
  assert.deepEqual(tabFromHash("#section-stock"), { tab: "stock", editingStock: true });
  assert.deepEqual(tabFromHash("#history"), { tab: "stock", editingStock: false });
  assert.equal(tabFromHash(""), null);
  assert.equal(tabFromHash("#something-else"), null);
});
