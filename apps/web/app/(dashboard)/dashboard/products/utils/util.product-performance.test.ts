import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCatalogPerformance, rentalsOf } from "./util.product-performance";

test("ranks by rentals, the revenue breaking ties", () => {
  const performance = buildCatalogPerformance({
    ranking: [
      { id: "a", name: "Kayak", revenue: "300.00", reservations: 2 },
      { id: "b", name: "Vélo", revenue: "90.00", reservations: 5 },
      { id: "d", name: "Remorque", revenue: "400.00", reservations: 2 },
    ],
    currency: "EUR",
  });

  assert.equal(rentalsOf(performance, "b").rank, 1);
  assert.equal(rentalsOf(performance, "d").rank, 2);
  assert.equal(rentalsOf(performance, "a").rank, 3);
  assert.equal(performance.maxRentals, 5);
  assert.equal(performance.rankedCount, 3);
});

test("a product nobody rented has no rank and counts zero", () => {
  const performance = buildCatalogPerformance({
    ranking: [
      { id: "a", name: "Kayak", revenue: "10.00", reservations: 1 },
      { id: "c", name: "Tente", revenue: "0.00", reservations: 0 },
    ],
    currency: "EUR",
  });

  assert.equal(performance.rankedCount, 1);
  assert.deepEqual(rentalsOf(performance, "c"), { rentals: 0, revenue: "0.00", rank: null });
  assert.deepEqual(rentalsOf(performance, "z"), { rentals: 0, revenue: "0.00", rank: null });
});

test("no rental over the window: nothing ranked", () => {
  const performance = buildCatalogPerformance({ ranking: [], currency: "EUR" });

  assert.equal(performance.rankedCount, 0);
  assert.equal(performance.maxRentals, 0);
});
