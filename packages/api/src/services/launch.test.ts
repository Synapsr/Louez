import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

import type { DeliverySettings, ProductDeliveryMode, StoreSettings } from "@louez/types";

import type { LaunchState } from "./launch";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const { buildLaunchChecklist } = await import("./launch");

// The checklist's pickup item reads each active product as checkout hands it
// over: a store that delivers every booking but cannot deliver still has its
// pickup-only products collected, and its other products said unbookable.

const urls = {
  dashboard: (path: string) => `https://app.example.test${path}`,
  storefront: (slug: string, path: string) => `https://${slug}.example.test${path}`,
};

// A store that delivers every booking and lets its products set their own mode.
const DELIVERY: DeliverySettings = {
  enabled: true,
  perProductDeliveryModeEnabled: true,
  mode: "required",
  pricePerKm: 1,
  minimumFee: 5,
  maximumDistance: null,
  freeDeliveryThreshold: null,
};

const REQUIRED_WITHOUT_COORDINATES: StoreSettings = {
  reservationMode: "request",
  advanceNoticeMinutes: 0,
  currency: "EUR",
  country: "FR",
  delivery: DELIVERY,
};

const stateOf = (activeDeliveryModes: ProductDeliveryMode[]): LaunchState => ({
  store: {
    id: "store",
    name: "Atelier",
    slug: "atelier",
    email: "atelier@example.test",
    phone: null,
    address: "12 quai de la Douane, Brest",
    latitude: null,
    longitude: null,
    settings: REQUIRED_WITHOUT_COORDINATES,
    cgv: null,
    legalNotice: null,
    logoUrl: null,
    stripeAccountId: null,
    stripeChargesEnabled: false,
    paymentProcessor: null,
    onboardingCompleted: false,
  },
  hasActiveProduct: activeDeliveryModes.length > 0,
  hasPricedProduct: activeDeliveryModes.length > 0,
  hasCategory: false,
  hasActiveLocation: false,
  activeDeliveryModes,
  gate: { accepts: true },
  legalProfile: null,
  hostedBy: null,
  milestones: null,
});

const pickupOf = (activeDeliveryModes: ProductDeliveryMode[]) =>
  buildLaunchChecklist(stateOf(activeDeliveryModes), urls).items.find(
    (item) => item.key === "pickup",
  );

test("pickup-only products are collected at the store's address, though it delivers every booking", () => {
  assert.equal(pickupOf(["pickup_only"])?.status, "done");
  assert.equal(pickupOf(["pickup_only", "optional"])?.status, "done");
});

test("products that follow the store are said unbookable while it cannot deliver", () => {
  const mixed = pickupOf(["pickup_only", "inherit"]);
  assert.equal(mixed?.status, "missing");
  assert.match(mixed?.why ?? "", /must be delivered.*needs the store's coordinates/);
  assert.ok(mixed?.tools.includes("products_update"));

  // With none to pick up, the store's own reason.
  const storeOnly = pickupOf(["inherit"]);
  assert.equal(storeOnly?.status, "missing");
  assert.match(storeOnly?.why ?? "", /only way to get a rental.*no usable coordinates/);
  assert.match(pickupOf([])?.why ?? "", /only way to get a rental/);
});

test("in a store that delivers, products picked up only still need a place to collect them", () => {
  const delivering: StoreSettings = {
    ...REQUIRED_WITHOUT_COORDINATES,
    delivery: { ...DELIVERY, mode: "optional" },
  };
  const pickupIn = (address: string | null, activeDeliveryModes: ProductDeliveryMode[]) => {
    const state = stateOf(activeDeliveryModes);
    return buildLaunchChecklist(
      {
        ...state,
        store: {
          ...state.store,
          address,
          latitude: "48.3904000",
          longitude: "-4.4861000",
          settings: delivering,
        },
      },
      urls,
    ).items.find((item) => item.key === "pickup");
  };

  const nowhere = pickupIn(null, ["pickup_only"]);
  assert.equal(nowhere?.status, "missing");
  assert.match(nowhere?.why ?? "", /picked up only, but the store has no address/);
  assert.ok(nowhere?.tools.includes("settings_create_location"));
  assert.ok(nowhere?.tools.includes("products_update"));

  // Products that may be delivered are handed over by delivery alone.
  assert.equal(pickupIn(null, ["inherit", "optional"])?.status, "done");
  assert.equal(pickupIn("12 quai de la Douane, Brest", ["pickup_only"])?.status, "done");
});

test("a store that does not let its products set their own mode hands each over as its own", () => {
  const storeOnly =
    (
      delivery: DeliverySettings,
      place: { latitude: string | null; longitude: string | null },
      address: string | null,
    ) =>
    (activeDeliveryModes: ProductDeliveryMode[]) => {
      const state = stateOf(activeDeliveryModes);
      return buildLaunchChecklist(
        {
          ...state,
          store: {
            ...state.store,
            ...place,
            address,
            settings: { ...REQUIRED_WITHOUT_COORDINATES, delivery },
          },
        },
        urls,
      ).items.find((item) => item.key === "pickup");
    };

  // Delivering every booking without coordinates: a pickup-only product kept is not collected.
  const required = storeOnly(
    { ...DELIVERY, perProductDeliveryModeEnabled: false },
    {
      latitude: null,
      longitude: null,
    },
    "12 quai de la Douane, Brest",
  );
  const kept = required(["pickup_only"]);
  assert.equal(kept?.status, "missing");
  assert.match(kept?.why ?? "", /only way to get a rental/);
  assert.ok(!kept?.tools.includes("products_update"));

  // Delivering on demand, with no place to collect: a pickup-only product kept is delivered.
  const onDemand = storeOnly(
    { ...DELIVERY, mode: "optional", perProductDeliveryModeEnabled: false },
    { latitude: "48.3904000", longitude: "-4.4861000" },
    null,
  );
  assert.equal(onDemand(["pickup_only", "delivery_only"])?.status, "done");

  // Delivery off: a delivery-only product kept is collected at the store's address.
  const off = storeOnly(
    { ...DELIVERY, enabled: false },
    { latitude: null, longitude: null },
    "12 quai de la Douane, Brest",
  );
  assert.equal(off(["delivery_only"])?.status, "done");
});
