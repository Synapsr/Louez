import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import { describeDelivery } from "./util.describe-delivery";

const describe = (overrides: Partial<Omit<DeliverySettings, "distanceUnit">>, rate?: object) => {
  const say = (key: string, values?: Record<string, string | number>) =>
    values ? `${key} ${values.distance ?? values.amount}` : key;
  return describeDelivery(
    {
      enabled: true,
      mode: "optional",
      pricePerKm: 1.5,
      minimumFee: 10,
      maximumDistance: null,
      freeDeliveryThreshold: null,
      ...overrides,
      ...rate,
    },
    { t: say, tCheckout: say, currency: "EUR", locale: "en-US" },
  );
};
const IN_MILES = { distanceUnit: "mi", pricePerMile: 2 };

test("the price is the checkout's before an address: the rate, or the distance offered", () => {
  assert.equal(describe({}), "deliveryOptional · €1.50/km");
  assert.equal(describe({}, IN_MILES), "deliveryOptional · €2.00/mi");
  assert.equal(describe({ freeDistance: 10 }), "deliveryOptional · deliveryFreeDistance 10 km");
  assert.equal(
    describe({ freeDistance: 6, maximumDistance: 25, mode: "required" }, IN_MILES),
    "deliveryRequired · deliveryRadius 25 mi · deliveryFreeDistance 6 mi",
  );
});

test("free from an amount says both; free at any distance says it alone, and included nothing more", () => {
  assert.equal(
    describe({ freeDeliveryThreshold: 150 }),
    "deliveryOptional · €1.50/km · deliveryFree €150.00",
  );
  assert.equal(describe({ freeDeliveryThreshold: 0 }), "deliveryOptional · free");
  assert.equal(
    describe({ minimumFee: 0, freeDeliveryThreshold: 150 }, { pricePerKm: 0 }),
    "deliveryOptional · free",
  );
  assert.equal(describe({ mode: "included", freeDeliveryThreshold: 150 }), "deliveryIncluded");
});
