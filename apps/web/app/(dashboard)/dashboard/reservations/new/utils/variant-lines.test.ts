import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCombinationKey } from "@louez/utils";

import type { Product, SelectedProduct } from "../types";
import {
  buildProductCombinations,
  getAxisValueOptions,
  getLineQuantityConstraints,
  getProductCombinationAvailabilityKey,
} from "./variant-lines";

const untrackedProduct: Product = {
  id: "cleaning-service",
  name: "Bike cleaning",
  price: "5.00",
  deposit: null,
  quantity: 1,
  stockKind: "untracked",
  deliveryMode: "inherit",
  pricingKind: "fixed",
  pricingMode: "day",
  images: null,
  trackUnits: false,
  bookingAttributeAxes: null,
  units: [],
  pricingTiers: [],
};

test("dashboard reservation lines do not cap an untracked product", () => {
  const line: SelectedProduct = {
    lineId: "line-1",
    productId: untrackedProduct.id,
    quantity: 50,
  };

  const constraints = getLineQuantityConstraints(untrackedProduct, line, [line], 100);

  assert.equal(constraints.lineMaxQuantity, null);
  assert.equal(constraints.hasBookingAttributes, false);
});

const pumps: Product = {
  ...untrackedProduct,
  id: "pumps",
  name: "Escarpins",
  quantity: 4,
  stockKind: "returnable",
  pricingKind: "duration",
  trackUnits: true,
  bookingAttributeAxes: [{ key: "shoe-size", label: "Pointure", position: 0 }],
  units: ["37", "38", "39", "39"].map((size) => ({
    lifecycleStatus: "active" as const,
    attributes: { "shoe-size": size },
  })),
};

test("the size list keeps reserved sizes and counts what the other lines took", () => {
  // Over the period, the 38 is rented elsewhere.
  const combinations = buildProductCombinations(
    pumps,
    new Map([
      [
        getProductCombinationAvailabilityKey(
          "pumps",
          buildCombinationKey(pumps.bookingAttributeAxes, { "shoe-size": "38" }),
        ),
        1,
      ],
    ]),
  );
  const first: SelectedProduct = {
    lineId: "line-1",
    productId: "pumps",
    quantity: 1,
    selectedAttributes: { "shoe-size": "39" },
  };
  const second: SelectedProduct = { lineId: "line-2", productId: "pumps", quantity: 1 };

  const options = getAxisValueOptions(pumps, "shoe-size", second, [first, second], combinations);

  assert.deepEqual(
    options.map(({ value, available, reserved }) => `${value}:${available}:${reserved}`),
    ["37:1:false", "38:0:true", "39:1:false"],
  );
});
