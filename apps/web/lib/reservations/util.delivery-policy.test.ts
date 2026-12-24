import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";
import { getDeliveryAvailability } from "@louez/utils";

import { linesAtFault } from "@louez/api/services/reservation-failure";

import { checkDeliveryPolicy, deliveryRefusalKey } from "./util.delivery-policy";

// The refusal a booking's products give its legs: the server's checks and the
// dashboard's forms read the same one.

/** A store that delivers on demand and lets its products set their own mode. */
const settings = (
  overrides: Partial<Omit<DeliverySettings, "distanceUnit">> = {},
): DeliverySettings => ({
  enabled: true,
  perProductDeliveryModeEnabled: true,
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
    details: { code: "delivery_mode_refused", productIds: ["stage"] },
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
      details: { code: "delivery_mode_refused", productIds: ["bike"] },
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
      availability: getDeliveryAvailability(settings(), { latitude: null, longitude: null }),
      products: [stage],
      delivery: atAddress,
    }),
    {
      ok: false,
      error: "errors.deliveryUnavailableForProducts",
      params: { products: "Stage" },
      details: { code: "delivery_mode_refused", productIds: ["stage"] },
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
      details: { code: "delivery_mode_refused", productIds: ["tent", "stage"] },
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

test("a store that does not let its products set their own mode: only its own refusals", () => {
  const onDemand = getDeliveryAvailability(
    settings({ perProductDeliveryModeEnabled: false }),
    BREST,
  );
  for (const delivery of [atStore, atAddress]) {
    assert.deepEqual(
      checkDeliveryPolicy({ availability: onDemand, products: [bike, stage, tent], delivery }),
      { ok: true, policy: "optional" },
    );
  }
  // Delivery off: a product kept delivered only is picked up, as the store's own are.
  const off = getDeliveryAvailability(settings({ enabled: false }), BREST);
  assert.deepEqual(
    checkDeliveryPolicy({ availability: off, products: [stage], delivery: atStore }),
    { ok: true, policy: "pickup_only" },
  );
  assert.deepEqual(
    checkDeliveryPolicy({ availability: off, products: [stage], delivery: atAddress }),
    { ok: false, error: "errors.deliveryNotEnabled" },
  );
  // A store that delivers every booking: a product kept picked up only is delivered.
  const required = getDeliveryAvailability(
    settings({ mode: "required", perProductDeliveryModeEnabled: false }),
    BREST,
  );
  assert.deepEqual(
    checkDeliveryPolicy({ availability: required, products: [bike], delivery: atAddress }),
    { ok: true, policy: "delivery_only" },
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

test("each refusal names the products it is due to, so a booking by line blames those only", () => {
  const chairs = { id: "chairs", name: "Chairs", deliveryMode: "optional" as const };
  const lines = [bike, stage, chairs].map((product) => ({ productId: product.id }));
  const conflict = checkDeliveryPolicy({
    availability: delivers,
    products: [bike, stage, chairs],
    delivery: atStore,
  });
  assert.ok(!conflict.ok);
  assert.deepEqual(
    linesAtFault(lines, conflict.details).map((line) => line.productId),
    ["bike", "stage"],
  );

  const pickedUp = checkDeliveryPolicy({
    availability: delivers,
    products: [stage, chairs],
    delivery: atStore,
  });
  assert.ok(!pickedUp.ok);
  assert.deepEqual(
    linesAtFault(lines, pickedUp.details).map((line) => line.productId),
    ["stage"],
  );
});
