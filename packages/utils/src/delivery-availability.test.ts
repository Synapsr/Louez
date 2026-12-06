import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";

import {
  getDeliveryAvailability,
  getProductDeliveryBadge,
  hasUsableStoreCoordinates,
  resolveCartDeliveryPolicy,
  resolveProductDeliveryMode,
} from "./delivery-availability";

const settings = (overrides: Partial<DeliverySettings> = {}): DeliverySettings => ({
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 10,
  maximumDistance: null,
  freeDeliveryThreshold: null,
  ...overrides,
});
const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };
const NOWHERE = { latitude: null, longitude: null };

test("address delivery needs delivery on and coordinates on the map", () => {
  assert.equal(getDeliveryAvailability(settings(), BREST).addressDelivery, true);
  assert.equal(getDeliveryAvailability(settings(), NOWHERE).addressDelivery, false);
  assert.equal(getDeliveryAvailability(settings({ enabled: false }), BREST).addressDelivery, false);
  assert.equal(getDeliveryAvailability(undefined, BREST).addressDelivery, false);
  // Checkout gets numbers, the server strings: both read the same.
  assert.equal(
    getDeliveryAvailability(settings(), { latitude: 48.39, longitude: -4.48 }).addressDelivery,
    true,
  );
});

test("delivery is on as the settings say, coordinates or not", () => {
  assert.equal(getDeliveryAvailability(settings(), NOWHERE).enabled, true);
  assert.equal(getDeliveryAvailability(settings({ enabled: false }), BREST).enabled, false);
  assert.equal(getDeliveryAvailability(undefined, BREST).enabled, false);
});

test("a delivery-only mode refuses a pickup while delivery is on, coordinates or not", () => {
  for (const mode of ["required", "included"] as const) {
    assert.equal(getDeliveryAvailability(settings({ mode }), NOWHERE).deliveryOnly, true);
    assert.equal(getDeliveryAvailability(settings({ mode }), BREST).deliveryOnly, true);
    assert.equal(
      getDeliveryAvailability(settings({ mode, enabled: false }), BREST).deliveryOnly,
      false,
    );
  }
  assert.equal(getDeliveryAvailability(settings(), BREST).deliveryOnly, false);
  assert.equal(
    getDeliveryAvailability(settings({ mode: "included" }), BREST).deliveryIncluded,
    true,
  );
});

test("coordinates: set, numeric and in range", () => {
  assert.equal(hasUsableStoreCoordinates("48.39", "-4.48"), true);
  assert.equal(hasUsableStoreCoordinates("", "-4.48"), false);
  assert.equal(hasUsableStoreCoordinates("abc", "-4.48"), false);
  assert.equal(hasUsableStoreCoordinates("123", "-4.48"), false);
  assert.equal(hasUsableStoreCoordinates(48.39, 181), false);
  assert.equal(hasUsableStoreCoordinates(0, 0), true);
});

// ---------------------------------------------------------------------------
// Product delivery modes, and the policy of a cart holding them
// ---------------------------------------------------------------------------

const PRODUCT_MODES = ["inherit", "pickup_only", "delivery_only", "optional"] as const;

/** Every way a store can be set: its mode, delivery on or off, coordinates or not. */
const STORES = [
  { name: "no delivery", settings: undefined, place: BREST },
  { name: "delivery off", settings: settings({ enabled: false }), place: BREST },
  { name: "optional", settings: settings(), place: BREST },
  { name: "optional, no coordinates", settings: settings(), place: NOWHERE },
  { name: "required", settings: settings({ mode: "required" }), place: BREST },
  { name: "required, no coordinates", settings: settings({ mode: "required" }), place: NOWHERE },
  { name: "included", settings: settings({ mode: "included" }), place: BREST },
  { name: "included, no coordinates", settings: settings({ mode: "included" }), place: NOWHERE },
  {
    name: "required, delivery off",
    settings: settings({ mode: "required", enabled: false }),
    place: BREST,
  },
] as const;

/** What each product mode becomes in each store, and whether it can then be booked. */
const EXPECTED: Record<
  (typeof STORES)[number]["name"],
  Record<(typeof PRODUCT_MODES)[number], [string, boolean]>
> = {
  "no delivery": {
    inherit: ["pickup_only", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", true],
    optional: ["pickup_only", false],
  },
  "delivery off": {
    inherit: ["pickup_only", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", true],
    optional: ["pickup_only", false],
  },
  optional: {
    inherit: ["optional", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", false],
    optional: ["optional", false],
  },
  "optional, no coordinates": {
    inherit: ["pickup_only", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", true],
    optional: ["pickup_only", false],
  },
  required: {
    inherit: ["delivery_only", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", false],
    optional: ["optional", false],
  },
  "required, no coordinates": {
    inherit: ["delivery_only", true],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", true],
    optional: ["pickup_only", false],
  },
  included: {
    inherit: ["delivery_only", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", false],
    optional: ["optional", false],
  },
  "included, no coordinates": {
    inherit: ["delivery_only", true],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", true],
    optional: ["pickup_only", false],
  },
  "required, delivery off": {
    inherit: ["pickup_only", false],
    pickup_only: ["pickup_only", false],
    delivery_only: ["delivery_only", true],
    optional: ["pickup_only", false],
  },
};

const availabilityOf = (store: (typeof STORES)[number]) =>
  getDeliveryAvailability(store.settings, store.place);

test("each product mode in each store: its effective mode, never a pickup for a delivery it cannot get", () => {
  for (const store of STORES) {
    for (const mode of PRODUCT_MODES) {
      const [expectedMode, unavailable] = EXPECTED[store.name][mode];
      assert.deepEqual(
        resolveProductDeliveryMode(mode, availabilityOf(store)),
        { mode: expectedMode, deliveryUnavailable: unavailable },
        `${mode} in a store "${store.name}"`,
      );
    }
  }
});

test("a product without a mode (an older row or cart line) follows the store", () => {
  for (const store of STORES) {
    const inherited = resolveProductDeliveryMode("inherit", availabilityOf(store));
    assert.deepEqual(resolveProductDeliveryMode(undefined, availabilityOf(store)), inherited);
    assert.deepEqual(resolveProductDeliveryMode(null, availabilityOf(store)), inherited);
  }
});

const product = (id: string, deliveryMode?: ProductDeliveryMode) => ({ id, deliveryMode });

test("a cart of one product takes that product's mode", () => {
  for (const store of STORES) {
    for (const mode of PRODUCT_MODES) {
      const [expectedMode, unavailable] = EXPECTED[store.name][mode];
      const policy = resolveCartDeliveryPolicy([product("p1", mode)], availabilityOf(store));
      assert.equal(
        policy.kind,
        unavailable ? "delivery_unavailable" : expectedMode,
        `${mode} alone in a store "${store.name}"`,
      );
    }
  }
});

test("an empty cart follows the store, as a product that inherits it", () => {
  for (const store of STORES) {
    assert.deepEqual(
      resolveCartDeliveryPolicy([], availabilityOf(store)).kind,
      resolveCartDeliveryPolicy([product("p1", "inherit")], availabilityOf(store)).kind,
      `an empty cart in a store "${store.name}"`,
    );
  }
});

test("a cart of every pair of modes, in every store", () => {
  /** The policy of a cart from the effective modes of its products. */
  const expectedKind = (modes: Array<[string, boolean]>): string => {
    const delivers = modes.filter(([mode]) => mode === "delivery_only");
    if (delivers.some(([, unavailable]) => unavailable)) return "delivery_unavailable";
    const picksUp = modes.some(([mode]) => mode === "pickup_only");
    if (delivers.length > 0 && picksUp) return "conflict";
    if (delivers.length > 0) return "delivery_only";
    if (picksUp) return "pickup_only";
    return "optional";
  };
  for (const store of STORES) {
    for (const first of PRODUCT_MODES) {
      for (const second of PRODUCT_MODES) {
        const policy = resolveCartDeliveryPolicy(
          [product("p1", first), product("p2", second)],
          availabilityOf(store),
        );
        assert.equal(
          policy.kind,
          expectedKind([EXPECTED[store.name][first], EXPECTED[store.name][second]]),
          `${first} + ${second} in a store "${store.name}"`,
        );
      }
    }
  }
});

test("in a store that delivers on demand: the rules of a mixed cart", () => {
  const optional = getDeliveryAvailability(settings(), BREST);
  const kindOf = (...modes: ProductDeliveryMode[]) =>
    resolveCartDeliveryPolicy(
      modes.map((mode, index) => product(`p${index}`, mode)),
      optional,
    ).kind;

  assert.equal(kindOf("pickup_only", "pickup_only", "pickup_only"), "pickup_only");
  assert.equal(kindOf("delivery_only", "delivery_only"), "delivery_only");
  assert.equal(kindOf("delivery_only", "optional", "inherit"), "delivery_only");
  assert.equal(kindOf("pickup_only", "optional", "inherit"), "pickup_only");
  assert.equal(kindOf("optional", "inherit", "optional"), "optional");
  assert.equal(kindOf("pickup_only", "optional", "delivery_only"), "conflict");
});

test("a conflict names the products on each side, each once and in cart order", () => {
  const policy = resolveCartDeliveryPolicy(
    [
      { id: "tent", name: "Tent", deliveryMode: "delivery_only" as const },
      { id: "bike", name: "Bike", deliveryMode: "pickup_only" as const },
      { id: "tent", name: "Tent", deliveryMode: "delivery_only" as const },
      { id: "chair", name: "Chair", deliveryMode: "inherit" as const },
      { id: "stage", name: "Stage", deliveryMode: "delivery_only" as const },
    ],
    getDeliveryAvailability(settings(), BREST),
  );
  assert.equal(policy.kind, "conflict");
  if (policy.kind !== "conflict") return;
  assert.deepEqual(
    policy.pickupOnly.map((item) => item.name),
    ["Bike"],
  );
  assert.deepEqual(
    policy.deliveryOnly.map((item) => item.name),
    ["Tent", "Stage"],
  );
});

test("products the store cannot deliver are named before any conflict", () => {
  const policy = resolveCartDeliveryPolicy(
    [product("bike", "pickup_only"), product("stage", "delivery_only"), product("tent")],
    getDeliveryAvailability(settings({ enabled: false }), BREST),
  );
  assert.equal(policy.kind, "delivery_unavailable");
  if (policy.kind !== "delivery_unavailable") return;
  assert.deepEqual(
    policy.deliveryOnly.map((item) => item.id),
    ["stage"],
  );
});

test("a pickup product in a delivery-only store is still picked up", () => {
  for (const mode of ["required", "included"] as const) {
    const availability = getDeliveryAvailability(settings({ mode }), BREST);
    assert.equal(
      resolveCartDeliveryPolicy([product("p1", "pickup_only")], availability).kind,
      "pickup_only",
    );
    assert.equal(
      resolveCartDeliveryPolicy(
        [product("p1", "pickup_only"), product("p2", "optional")],
        availability,
      ).kind,
      "pickup_only",
    );
    assert.equal(
      resolveCartDeliveryPolicy([product("p1", "pickup_only"), product("p2")], availability).kind,
      "conflict",
    );
  }
});

test("a badge only on a product that sets its own pickup or delivery", () => {
  assert.equal(getProductDeliveryBadge("pickup_only"), "pickup_only");
  assert.equal(getProductDeliveryBadge("delivery_only"), "delivery_only");
  assert.equal(getProductDeliveryBadge("inherit"), null);
  assert.equal(getProductDeliveryBadge("optional"), null);
  assert.equal(getProductDeliveryBadge(undefined), null);
});
