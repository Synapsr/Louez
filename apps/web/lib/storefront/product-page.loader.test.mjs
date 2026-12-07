import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./product-page.loader.ts", import.meta.url), "utf8");
const compiled = stripTypeScriptTypes(
  source.slice(source.indexOf("const loadRelatedProducts"), source.indexOf("const readStoredAxes")),
);

test("related cards retain catalog booking data and exclude the current product before pagination", async () => {
  const sameCategoryCards = Array.from({ length: 4 }, (_, index) => ({
    id: `related-${index + 1}`,
    bookingAttributeAxes: [{ key: "size", values: ["S", "L"] }],
    accessories: [{ id: "helmet", required: true, requiredQuantity: 1 }],
    seasonalPricings: [{ id: "summer", basePrice: 80 }],
  }));
  const fallbackCard = { id: "cross-category-1" };
  const calls = [];
  const load = runInNewContext(`${compiled}; loadRelatedProducts`, {
    MIN_RELATED_PRODUCTS: 4,
    RELATED_PRODUCTS_LIMIT: 12,
    loadStoreAccessoryIds: async () => new Set(),
    mergeRelatedProducts: ({ sameCategory, fallback, excludeIds, limit }) => {
      const seen = new Set(excludeIds);
      const merged = [];
      for (const item of [...sameCategory, ...fallback]) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
        if (merged.length >= limit) break;
      }
      return merged;
    },
    loadCatalogProducts: async (input) => {
      calls.push(input);
      assert.equal(input.storeId, "store");
      assert.equal(input.excludeProductId, "current");
      if (input.category === "category") {
        assert.equal(input.limit, 12);
        return { products: sameCategoryCards };
      }
      return { products: [fallbackCard] };
    },
  });

  const cards = await load("store", { id: "current", categoryId: "category" });
  assert.deepEqual(cards, sameCategoryCards);
  assert.equal(calls.length, 1);

  const fallbackCards = await load("store", { id: "current", categoryId: null });
  assert.deepEqual(fallbackCards, [fallbackCard]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].category, null);
});
