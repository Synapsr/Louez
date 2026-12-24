import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import { describeDelivery } from "./util.describe-delivery";

const describe = (overrides: Partial<Omit<DeliverySettings, "distanceUnit">>) =>
  describeDelivery(
    {
      enabled: true,
      mode: "optional",
      pricePerKm: 1.5,
      minimumFee: 10,
      maximumDistance: null,
      freeDeliveryThreshold: null,
      ...overrides,
    },
    (key, values) => (values ? `${key} ${Object.values(values).join(" ")}` : key),
    "EUR",
    "en-US",
  );

test("the minimum fee is the starting price only when a trip always costs it", () => {
  assert.equal(describe({}), "deliveryOptional · deliveryFrom €10.00");
  assert.equal(describe({ freeDistance: 10 }), "deliveryOptional");
  assert.equal(describe({ minimumFee: 0 }), "deliveryOptional");
});

test("free from an amount says it; free from 0, or included, names no price", () => {
  assert.equal(describe({ freeDeliveryThreshold: 150 }), "deliveryOptional · deliveryFree €150.00");
  assert.equal(describe({ freeDeliveryThreshold: 0 }), "deliveryOptional");
  assert.equal(
    describe({ freeDeliveryThreshold: 0, maximumDistance: 30, mode: "required" }),
    "deliveryRequired · deliveryRadius 30 km",
  );
  assert.equal(describe({ mode: "included", freeDeliveryThreshold: 150 }), "deliveryIncluded");
});
