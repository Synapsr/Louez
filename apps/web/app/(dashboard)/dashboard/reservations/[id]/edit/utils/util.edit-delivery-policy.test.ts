import assert from "node:assert/strict";
import { test } from "node:test";

import { readEditDeliveryPolicy } from "./util.edit-delivery-policy";

// An edit is checked against its products' delivery modes once it changes
// its legs or its products; a reservation keeps the legs it was booked with.

// A store that delivers on demand and lets its products set their own mode.
const storeDelivery = {
  deliverySettings: {
    enabled: true,
    perProductDeliveryModeEnabled: true,
    mode: "optional" as const,
    pricePerKm: 1,
    minimumFee: 5,
    maximumDistance: null,
    freeDeliveryThreshold: null,
  },
  store: { latitude: 48.3904, longitude: -4.4861 },
};
const products = [
  { id: "tent", name: "Tent", deliveryMode: "inherit" as const },
  { id: "bike", name: "Bike", deliveryMode: "pickup_only" as const },
  { id: "stage", name: "Stage", deliveryMode: "delivery_only" as const },
];
const atStore = { outbound: "store" as const, return: "store" as const };
const delivered = { outbound: "address" as const, return: "address" as const };

test("an edit that changes nothing of its legs or products is never refused for them", () => {
  const read = readEditDeliveryPolicy({
    ...storeDelivery,
    products,
    productIds: ["stage"],
    initialProductIds: ["stage"],
    legs: atStore,
    initialLegs: atStore,
  });
  assert.deepEqual(read, { policy: "delivery_only", refusal: null });
});

test("adding a product, or moving a leg, checks the reservation against its products", () => {
  const added = readEditDeliveryPolicy({
    ...storeDelivery,
    products,
    productIds: ["tent", "stage"],
    initialProductIds: ["tent"],
    legs: atStore,
    initialLegs: atStore,
  });
  assert.equal(added.refusal?.error, "errors.deliveryRequiredForProducts");
  assert.deepEqual(added.refusal?.params, { products: "Stage" });

  const moved = readEditDeliveryPolicy({
    ...storeDelivery,
    products,
    productIds: ["bike"],
    initialProductIds: ["bike"],
    legs: { outbound: "store", return: "address" },
    initialLegs: atStore,
  });
  assert.equal(moved.refusal?.error, "errors.deliveryRefusedForProducts");

  const mixed = readEditDeliveryPolicy({
    ...storeDelivery,
    products,
    productIds: ["bike", "stage"],
    initialProductIds: ["bike"],
    legs: delivered,
    initialLegs: atStore,
  });
  assert.equal(mixed.refusal?.error, "errors.deliveryModeConflict");
});

test("the policy of the lines, which says whether a minimum order applies", () => {
  const optional = readEditDeliveryPolicy({
    ...storeDelivery,
    products,
    productIds: ["tent"],
    initialProductIds: ["tent"],
    legs: delivered,
    initialLegs: delivered,
  });
  assert.equal(optional.policy, "optional");
  const required = readEditDeliveryPolicy({
    ...storeDelivery,
    products,
    productIds: ["tent", "stage"],
    initialProductIds: ["tent", "stage"],
    legs: delivered,
    initialLegs: delivered,
  });
  assert.deepEqual(required, { policy: "delivery_only", refusal: null });
});

test("a store that delivers without coordinates refuses a product delivered only", () => {
  const read = readEditDeliveryPolicy({
    ...storeDelivery,
    store: { latitude: null, longitude: null },
    products,
    productIds: ["tent", "stage"],
    initialProductIds: ["tent"],
    legs: atStore,
    initialLegs: atStore,
  });
  assert.equal(read.refusal?.error, "errors.deliveryUnavailableForProducts");
  assert.deepEqual(read.refusal?.params, { products: "Stage" });
});

test("a store that does not let its products set their own mode, or does not deliver, refuses none of them", () => {
  for (const deliverySettings of [
    { ...storeDelivery.deliverySettings, perProductDeliveryModeEnabled: false },
    { ...storeDelivery.deliverySettings, enabled: false },
    undefined,
  ]) {
    const read = readEditDeliveryPolicy({
      ...storeDelivery,
      deliverySettings,
      products,
      productIds: ["tent", "bike", "stage"],
      initialProductIds: ["tent"],
      legs: atStore,
      initialLegs: atStore,
    });
    assert.equal(read.refusal, null);
    assert.equal(read.policy, deliverySettings?.enabled ? "optional" : "pickup_only");
  }
});
