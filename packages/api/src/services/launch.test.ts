import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

import type { ProductDeliveryMode, StoreSettings } from "@louez/types";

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

const REQUIRED_WITHOUT_COORDINATES: StoreSettings = {
  reservationMode: "request",
  advanceNoticeMinutes: 0,
  currency: "EUR",
  country: "FR",
  delivery: {
    enabled: true,
    mode: "required",
    pricePerKm: 1,
    minimumFee: 5,
    maximumDistance: null,
    freeDeliveryThreshold: null,
  },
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
