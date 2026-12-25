import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import { simulateDelivery } from "./util.simulate-delivery";

const IN_KM = {
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  freeDistance: 10,
  minimumFee: 15,
  maximumDistance: null,
  freeDeliveryThreshold: null,
} satisfies DeliverySettings;

const settings = (
  overrides: Partial<Omit<DeliverySettings, "distanceUnit">> = {},
): DeliverySettings => ({ ...IN_KM, ...overrides });

test("a trip is free within the free distance, then charged for the rest only", () => {
  const at = (distance: number) => simulateDelivery(settings(), { distance, orderTotal: 100 });
  assert.deepEqual(at(8), { kind: "free" });
  assert.deepEqual(at(10), { kind: "free" });
  assert.deepEqual(at(20), { kind: "minimumFee", fee: 15 });
  assert.deepEqual(at(30), { kind: "perUnit", fee: 30, chargedDistance: 20 });
});

test("without a free distance, the whole distance is charged", () => {
  assert.deepEqual(
    simulateDelivery(settings({ freeDistance: null }), { distance: 30, orderTotal: 100 }),
    { kind: "perUnit", fee: 45, chargedDistance: 30 },
  );
});

test("a free delivery amount of 0 offers every delivery, as at checkout", () => {
  assert.deepEqual(
    simulateDelivery(settings({ freeDeliveryThreshold: 0 }), { distance: 30, orderTotal: 0 }),
    { kind: "free" },
  );
});

test("an address beyond the maximum distance is refused, free or not", () => {
  const nearby = settings({ freeDistance: 50, maximumDistance: 25, freeDeliveryThreshold: 50 });
  assert.deepEqual(simulateDelivery(nearby, { distance: 30, orderTotal: 100 }), {
    kind: "tooFar",
  });
});

test("the minimum order comes first, for a delivery the customer chooses", () => {
  const minimum = { minimumOrderAmountForDelivery: 200 };
  const trip = { distance: 8, orderTotal: 100 };
  assert.deepEqual(simulateDelivery(settings(minimum), trip), { kind: "minimumOrder" });
  assert.deepEqual(simulateDelivery(settings({ ...minimum, mode: "required" }), trip), {
    kind: "free",
  });
});

test("10.4 km is not 10 km: beyond the distance offered, and beyond the maximum", () => {
  const offered = settings({ minimumFee: 10 });
  assert.deepEqual(simulateDelivery(offered, { distance: 10, orderTotal: 100 }), {
    kind: "free",
  });
  assert.deepEqual(simulateDelivery(offered, { distance: 10.4, orderTotal: 100 }), {
    kind: "minimumFee",
    fee: 10,
  });
  const nearby = settings({ maximumDistance: 10 });
  assert.deepEqual(simulateDelivery(nearby, { distance: 10.4, orderTotal: 100 }), {
    kind: "tooFar",
  });
});

test("a store in miles is simulated over its miles, as its customers read them", () => {
  const { pricePerKm: _, ...terms } = IN_KM;
  const inMiles: DeliverySettings = {
    ...terms,
    distanceUnit: "mi",
    pricePerMile: 2,
    freeDistance: 6,
    minimumFee: 5,
  };
  const at = (distance: number) => simulateDelivery(inMiles, { distance, orderTotal: 100 });
  assert.deepEqual(at(6), { kind: "free" });
  assert.deepEqual(at(6.01), { kind: "minimumFee", fee: 5 });
  assert.deepEqual(at(10.3), { kind: "perUnit", fee: 8.6, chargedDistance: 4.3 });
});
