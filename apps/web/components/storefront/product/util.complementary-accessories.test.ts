import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { AccessoryLink } from "@/lib/storefront/storefront.types";

import {
  resolveActiveExtraIds,
  selectComplementaryAccessories,
  shouldOfferExtrasModal,
  toggleExtraId,
} from "./util.complementary-accessories";

const makeAccessory = (overrides: Partial<AccessoryLink> & { id: string }): AccessoryLink => ({
  name: overrides.id,
  price: "5",
  deposit: "0",
  images: null,
  quantity: 4,
  required: false,
  requiredQuantity: 1,
  pricingKind: "duration",
  pricingMode: "day",
  basePeriodMinutes: 1440,
  ...overrides,
});

describe("util.complementary-accessories", () => {
  test("selects only optional in-stock accessories not already in cart", () => {
    const accessories: AccessoryLink[] = [
      makeAccessory({ id: "lock", required: true }),
      makeAccessory({ id: "helmet", required: false, quantity: 3 }),
      makeAccessory({ id: "child-seat", required: false, quantity: 0 }),
      makeAccessory({ id: "basket", required: false, quantity: null }),
      makeAccessory({ id: "already-in-cart", required: false, quantity: 5 }),
    ];

    const result = selectComplementaryAccessories(accessories, new Set(["already-in-cart"]));
    assert.deepEqual(
      result.map((item) => item.id),
      ["helmet", "basket"],
    );
  });

  test("toggles extra ids immutably", () => {
    const initial = new Set<string>(["helmet"]);
    const added = toggleExtraId(initial, "basket");
    assert.deepEqual([...added], ["helmet", "basket"]);
    assert.deepEqual([...initial], ["helmet"]);

    const removed = toggleExtraId(added, "helmet");
    assert.deepEqual([...removed], ["basket"]);
  });

  test("drops selected extras that are no longer offerable", () => {
    const offerable = [makeAccessory({ id: "helmet" })];
    const active = resolveActiveExtraIds(new Set(["helmet", "already-in-cart"]), offerable);
    assert.deepEqual([...active], ["helmet"]);
  });

  test("offers the upsell modal only when visitor selected zero extras and optional extras exist", () => {
    const offerable = [makeAccessory({ id: "helmet" })];
    assert.equal(shouldOfferExtrasModal(new Set(), offerable), true);
    assert.equal(shouldOfferExtrasModal(new Set(["helmet"]), offerable), false);
    assert.equal(shouldOfferExtrasModal(new Set(), []), false);
  });
});
