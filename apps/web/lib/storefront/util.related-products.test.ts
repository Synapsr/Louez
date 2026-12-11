import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { mergeRelatedProducts } from "./util.related-products";

const item = (id: string) => ({ id });

describe("mergeRelatedProducts", () => {
  it("keeps same-category products untouched when there are at least four", () => {
    const sameCategory = [item("a"), item("b"), item("c"), item("d")];
    const fallback = [item("e"), item("f")];

    assert.deepEqual(
      mergeRelatedProducts({ sameCategory, fallback }).map((p) => p.id),
      ["a", "b", "c", "d"],
    );
  });

  it("fills sparse categories with non-accessory store products while excluding inline accessories", () => {
    const result = mergeRelatedProducts({
      sameCategory: [item("urban-s")],
      fallback: [
        item("urban-l"),
        item("urban-s"),
        item("ebike"),
        item("mtb-1"),
        item("mtb-2"),
        item("helmet"),
        item("baby-seat"),
      ],
      excludeIds: new Set(["urban-l", "helmet", "baby-seat"]),
      deprioritizedIds: new Set(["helmet", "baby-seat"]),
    });

    assert.deepEqual(
      result.map((p) => p.id),
      ["urban-s", "ebike", "mtb-1", "mtb-2"],
    );
  });

  it("prioritizes primary products over store accessories from other categories", () => {
    const result = mergeRelatedProducts({
      sameCategory: [],
      fallback: [item("lock"), item("ebike"), item("mtb-1"), item("mtb-2"), item("mtb-3")],
      excludeIds: new Set(["current"]),
      deprioritizedIds: new Set(["lock"]),
    });

    assert.deepEqual(
      result.map((p) => p.id),
      ["ebike", "mtb-1", "mtb-2", "mtb-3"],
    );
  });

  it("falls back to deprioritized items when the store has fewer than four primary products", () => {
    const result = mergeRelatedProducts({
      sameCategory: [],
      fallback: [item("ebike"), item("lock")],
      excludeIds: new Set(["current"]),
      deprioritizedIds: new Set(["lock"]),
    });

    assert.deepEqual(
      result.map((p) => p.id),
      ["ebike", "lock"],
    );
  });
});
