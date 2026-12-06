import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";
import { getDeliveryAvailability } from "@louez/utils";

import { checkDeliveryPolicy, deliveryRefusalKey } from "./util.delivery-policy";

// The refusal a booking's products give its legs: the server's checks and the
// dashboard's forms read the same one.

const settings = (overrides: Partial<DeliverySettings> = {}): DeliverySettings => ({
  enabled: true,
  mode: "optional",
  pricePerKm: 1,
  minimumFee: 5,
  maximumDistance: null,
  freeDeliveryThreshold: null,
  ...overrides,
});
const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };
const delivers = getDeliveryAvailability(settings(), BREST);
const atStore = { outbound: { method: "store" as const }, return: { method: "store" as const } };
const atAddress = {
  outbound: { method: "address" as const },
  return: { method: "address" as const },
};
const tent = { id: "tent", name: "Tent", deliveryMode: "inherit" as const };
const bike = { id: "bike", name: "Bike", deliveryMode: "pickup_only" as const };
const stage = { id: "stage", name: "Stage", deliveryMode: "delivery_only" as const };

test("the legs each policy takes, and the policy a booking then has", () => {
  assert.deepEqual(
    checkDeliveryPolicy({ availability: delivers, products: [tent], delivery: atStore }),
    {
      ok: true,
      policy: "optional",
    },
  );
  assert.deepEqual(
    checkDeliveryPolicy({ availability: delivers, products: [stage, tent], delivery: atAddress }),
    { ok: true, policy: "delivery_only" },
  );
  assert.deepEqual(
    checkDeliveryPolicy({ availability: delivers, products: [bike, tent], delivery: atStore }),
    { ok: true, policy: "pickup_only" },
  );
  // A booking without legs is at the store.
  assert.deepEqual(
    checkDeliveryPolicy({ availability: delivers, products: [bike], delivery: undefined }),
    { ok: true, policy: "pickup_only" },
  );
});

test("each refusal names its products", () => {
  const halfDelivered = checkDeliveryPolicy({
    availability: delivers,
    products: [stage],
    delivery: { outbound: { method: "address" } },
  });
  assert.deepEqual(halfDelivered, {
    ok: false,
    error: "errors.deliveryRequiredForProducts",
    params: { products: "Stage" },
  });
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: delivers,
      products: [bike],
      delivery: { outbound: { method: "store" }, return: { method: "address" } },
    }),
    {
      ok: false,
      error: "errors.deliveryRefusedForProducts",
      params: { products: "Bike" },
    },
  );
  const conflict = checkDeliveryPolicy({
    availability: delivers,
    products: [bike, stage],
    delivery: atStore,
  });
  assert.equal(!conflict.ok && conflict.error, "errors.deliveryModeConflict");
  assert.deepEqual(!conflict.ok && conflict.params, { pickupOnly: "Bike", deliveryOnly: "Stage" });
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: getDeliveryAvailability(settings({ enabled: false }), BREST),
      products: [stage],
      delivery: atAddress,
    }),
    {
      ok: false,
      error: "errors.deliveryUnavailableForProducts",
      params: { products: "Stage" },
    },
  );
});

test("a store that delivers every booking keeps its own refusal; one that does not deliver says why", () => {
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: getDeliveryAvailability(settings({ mode: "required" }), BREST),
      products: [tent, stage],
      delivery: atStore,
    }),
    {
      ok: false,
      error: "errors.deliveryRequired",
    },
  );
  // A booking picked up only never takes an address leg, whatever the reason.
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: getDeliveryAvailability(settings({ enabled: false }), BREST),
      products: [tent],
      delivery: { outbound: { method: "store" }, return: { method: "address" } },
    }),
    { ok: false, error: "errors.deliveryNotEnabled" },
  );
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: getDeliveryAvailability(settings(), { latitude: null, longitude: null }),
      products: [tent, bike],
      delivery: atAddress,
    }),
    { ok: false, error: "errors.storeCoordinatesNotConfigured" },
  );
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: getDeliveryAvailability(undefined, BREST),
      products: [tent],
      delivery: atStore,
    }),
    { ok: true, policy: "pickup_only" },
  );
});

test("a refusal keeps its own key where no params travel, a general one where it names products", () => {
  const named = checkDeliveryPolicy({
    availability: delivers,
    products: [stage],
    delivery: atStore,
  });
  assert.ok(!named.ok);
  assert.equal(deliveryRefusalKey(named), "errors.deliveryNotAllowedForProducts");
  const storeWide = checkDeliveryPolicy({
    availability: getDeliveryAvailability(settings({ enabled: false }), BREST),
    products: [tent],
    delivery: atAddress,
  });
  assert.ok(!storeWide.ok);
  assert.equal(deliveryRefusalKey(storeWide), "errors.deliveryNotEnabled");
});

test("without products, a delivery the store cannot make is the store's own refusal", () => {
  assert.deepEqual(
    checkDeliveryPolicy({
      availability: getDeliveryAvailability(settings({ mode: "required" }), {
        latitude: null,
        longitude: null,
      }),
      products: [],
      delivery: atStore,
    }),
    { ok: false, error: "errors.deliveryRequired" },
  );
});
