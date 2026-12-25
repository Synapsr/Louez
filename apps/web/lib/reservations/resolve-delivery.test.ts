import assert from "node:assert/strict";
import { mock, test } from "node:test";

import type { DeliverySettings } from "@louez/types";

// Delivery of a demo store (lib/demo) is never routed: no paid routing call,
// a straight line. Any other store is routed as before.

const routed: unknown[] = [];
let routeKm = 12;
mock.module("@louez/api/services", {
  namedExports: {
    getRouteDistance: async (params: unknown) => {
      routed.push(params);
      return { distanceKm: routeKm, source: "route" };
    },
  },
});
mock.module("@louez/api/services/location-snapshots", {
  namedExports: { resolveReservationLocationSnapshot: async () => null },
});

const loadResolveDelivery = async () => (await import("./resolve-delivery")).resolveDelivery;
const loadModule = async () => import("./resolve-delivery");

const settings = {
  enabled: true,
  perProductDeliveryModeEnabled: true,
  mode: "optional" as const,
  pricePerKm: 1.2,
  minimumFee: 25,
  maximumDistance: 40,
  freeDeliveryThreshold: null,
};
const leg = {
  method: "address" as const,
  address: "Domaine de la Chênaie, route de la Loire",
  city: "Vertou",
  postalCode: "44120",
  latitude: 47.1662,
  longitude: -1.4583,
};
const tent = { id: "tent", name: "Tente de réception", deliveryMode: "inherit" as const };
const store = (demoVertical: string | null) => ({
  id: "store_1",
  name: "Les Jolis Jours",
  address: "12 rue des Ateliers, 44800 Saint-Herblain",
  latitude: "47.2120000",
  longitude: "-1.6500000",
  settings: { country: "FR" },
  demoVertical,
});

test("a demo store's delivery is measured in a straight line, never routed", async () => {
  const resolveDelivery = await loadResolveDelivery();
  routed.length = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("no network call from a demo store's delivery");
  }) as typeof fetch;
  try {
    const result = await resolveDelivery({
      store: store("evenementiel"),
      settings,
      delivery: { outbound: leg, return: leg },
      products: [tent],
      subtotal: 600,
    });
    assert.equal(result.ok, true);
    assert.equal(routed.length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("any other store's delivery is routed", async () => {
  const resolveDelivery = await loadResolveDelivery();
  routed.length = 0;
  const result = await resolveDelivery({
    store: store(null),
    settings,
    delivery: { outbound: leg, return: leg },
    products: [tent],
    subtotal: 600,
  });
  assert.equal(result.ok, true);
  assert.equal(routed.length, 2);
});

test("an address on a coordinate of 0 is routed; one without its place is asked for", async () => {
  const resolveDelivery = await loadResolveDelivery();
  const resolve = (outbound: { latitude?: number; longitude?: number }) =>
    resolveDelivery({
      store: store(null),
      settings,
      delivery: { outbound: { ...leg, ...outbound }, return: pickupLeg },
      products: [tent],
      subtotal: 600,
    });
  for (const zero of [{ longitude: 0 }, { latitude: 0 }]) {
    routed.length = 0;
    assert.equal((await resolve(zero)).ok, true);
    assert.equal(routed.length, 1);
  }
  const unplaced = await resolve({ longitude: undefined });
  assert.equal(!unplaced.ok && unplaced.error, "errors.deliveryAddressRequired");
});

// Each product's delivery mode, as the server read it, decides the legs.

const pickupLeg = { method: "store" as const };
const bike = { id: "bike", name: "Vélo cargo", deliveryMode: "pickup_only" as const };
const stage = { id: "stage", name: "Scène 6x4", deliveryMode: "delivery_only" as const };
const chairs = { id: "chairs", name: "Chaises", deliveryMode: "optional" as const };

test("products to pick up and products to deliver are refused together, each named", async () => {
  const { resolveDelivery } = await loadModule();
  const result = await resolveDelivery({
    store: store(null),
    settings,
    delivery: { outbound: leg, return: leg },
    products: [bike, stage, tent],
    subtotal: 600,
  });
  assert.deepEqual(result, {
    ok: false,
    error: "errors.deliveryModeConflict",
    params: { pickupOnly: "Vélo cargo", deliveryOnly: "Scène 6x4" },
    details: {
      code: "delivery_mode_conflict",
      pickupOnlyProductIds: ["bike"],
      deliveryOnlyProductIds: ["stage"],
    },
  });
});

test("a product that must be delivered is never picked up instead", async () => {
  const { resolveDelivery } = await loadModule();
  const atStore = await resolveDelivery({
    store: store(null),
    settings,
    delivery: { outbound: pickupLeg, return: leg },
    products: [stage, chairs],
    subtotal: 600,
  });
  assert.equal(atStore.ok, false);
  assert.equal(!atStore.ok && atStore.error, "errors.deliveryRequiredForProducts");
  assert.deepEqual(!atStore.ok && atStore.params, { products: "Scène 6x4" });

  const noCoordinates = await resolveDelivery({
    store: { ...store(null), latitude: null, longitude: null },
    settings,
    delivery: { outbound: leg, return: leg },
    products: [stage],
    subtotal: 600,
  });
  assert.equal(!noCoordinates.ok && noCoordinates.error, "errors.deliveryUnavailableForProducts");
});

test("a store that does not let its products set their own mode hands each over as its own", async () => {
  const { resolveDelivery } = await loadModule();
  const storeOnly = { ...settings, perProductDeliveryModeEnabled: false };
  const delivered = await resolveDelivery({
    store: store(null),
    settings: storeOnly,
    delivery: { outbound: leg, return: leg },
    products: [bike, stage, tent],
    subtotal: 600,
  });
  assert.equal(delivered.ok && delivered.delivery.policy, "optional");
  const pickedUp = await resolveDelivery({
    store: store(null),
    settings: storeOnly,
    delivery: { outbound: pickupLeg, return: pickupLeg },
    products: [bike, stage, tent],
    subtotal: 600,
  });
  assert.equal(pickedUp.ok && pickedUp.delivery.policy, "optional");

  const required = await resolveDelivery({
    store: store(null),
    settings: { ...storeOnly, mode: "required" },
    delivery: { outbound: pickupLeg, return: pickupLeg },
    products: [bike],
    subtotal: 600,
  });
  assert.equal(!required.ok && required.error, "errors.deliveryRequired");

  // Delivery off: a product kept delivered only is picked up, never refused.
  for (const offSettings of [{ ...settings, enabled: false }, undefined]) {
    const noDelivery = await resolveDelivery({
      store: store(null),
      settings: offSettings,
      delivery: { outbound: pickupLeg, return: pickupLeg },
      products: [stage, bike],
      subtotal: 600,
    });
    assert.equal(noDelivery.ok && noDelivery.delivery.policy, "pickup_only");
  }
});

test("a delivery-only store keeps its own refusal, and lets a pickup-only product be picked up", async () => {
  const { resolveDelivery } = await loadModule();
  const required = { ...settings, mode: "required" as const };
  const atStore = await resolveDelivery({
    store: store(null),
    settings: required,
    delivery: { outbound: pickupLeg, return: pickupLeg },
    products: [tent],
    subtotal: 600,
  });
  assert.equal(!atStore.ok && atStore.error, "errors.deliveryRequired");

  const pickedUp = await resolveDelivery({
    store: store(null),
    settings: required,
    delivery: { outbound: pickupLeg, return: pickupLeg },
    products: [bike, chairs],
    subtotal: 600,
  });
  assert.equal(pickedUp.ok, true);
  assert.equal(pickedUp.ok && pickedUp.delivery.policy, "pickup_only");
  assert.equal(pickedUp.ok && pickedUp.delivery.fee, 0);
});

test("a pickup-only product refuses an address leg, either way", async () => {
  const { resolveDelivery } = await loadModule();
  for (const delivery of [
    { outbound: leg, return: pickupLeg },
    { outbound: pickupLeg, return: leg },
  ]) {
    const result = await resolveDelivery({
      store: store(null),
      settings,
      delivery,
      products: [bike, chairs],
      subtotal: 600,
    });
    assert.equal(!result.ok && result.error, "errors.deliveryRefusedForProducts");
    assert.deepEqual(!result.ok && result.params, { products: "Vélo cargo" });
  }
  // A store that does not deliver says so, as it always has.
  const off = await resolveDelivery({
    store: store(null),
    settings: { ...settings, enabled: false },
    delivery: { outbound: leg, return: leg },
    products: [tent],
    subtotal: 600,
  });
  assert.equal(!off.ok && off.error, "errors.deliveryNotEnabled");
});

test("the minimum order for delivery applies to an optional delivery only", async () => {
  const { resolveDelivery, validateDeliveryMinimumOrder } = await loadModule();
  const withMinimum: DeliverySettings = { ...settings, minimumOrderAmountForDelivery: 1000 };
  const resolve = async (
    products: Array<typeof tent | typeof stage | typeof chairs>,
    overrides: Partial<Omit<DeliverySettings, "distanceUnit">> = {},
  ) => {
    const result = await resolveDelivery({
      store: store(null),
      settings: { ...withMinimum, ...overrides },
      delivery: { outbound: leg, return: leg },
      products,
      subtotal: 600,
    });
    assert.equal(result.ok, true);
    if (!result.ok) throw new Error("unreachable");
    return validateDeliveryMinimumOrder(result.delivery, 600);
  };

  assert.deepEqual(await resolve([tent, chairs]), {
    ok: false,
    error: "errors.deliveryMinimumOrderAmountNotMet",
    params: { amount: "1000.00" },
  });
  assert.deepEqual(await resolve([stage, chairs]), { ok: true });
  assert.deepEqual(await resolve([tent], { mode: "required" }), { ok: true });
  assert.deepEqual(await resolve([tent], { mode: "included" }), { ok: true });
});

test("the minimum follows the cart's policy, not the store's mode", async () => {
  const { resolveDelivery, validateDeliveryMinimumOrder } = await loadModule();
  const minimumOf = async (
    products: Array<typeof stage | typeof chairs>,
    mode: DeliverySettings["mode"],
    subtotal: number,
  ) => {
    const result = await resolveDelivery({
      store: store(null),
      settings: { ...settings, mode, minimumOrderAmountForDelivery: 100 },
      delivery: { outbound: leg, return: leg },
      products,
      subtotal,
    });
    if (!result.ok) throw new Error(result.error);
    return validateDeliveryMinimumOrder(result.delivery, subtotal).ok;
  };
  // A product the customer may have delivered, in a store that delivers every booking.
  for (const mode of ["required", "included"] as const) {
    assert.equal(await minimumOf([chairs], mode, 50), false, `${mode}: below the minimum`);
    assert.equal(await minimumOf([chairs], mode, 120), true, `${mode}: above it`);
  }
  assert.equal(await minimumOf([stage], "optional", 50), true, "delivered only: no minimum");
});

// Under the locks, the delivery resolved before them is confirmed against
// the store's row as it is then, without measuring a route again.

test("a delivery confirmed under the locks: the same store, radius and tariff, or a refusal", async () => {
  const { resolveDelivery, confirmDelivery } = await loadModule();
  const withRadius: DeliverySettings = { ...settings, maximumDistance: 30 };
  const resolved = await resolveDelivery({
    store: store(null),
    settings: withRadius,
    delivery: { outbound: leg, return: leg },
    products: [stage],
    subtotal: 600,
  });
  assert.ok(resolved.ok);
  if (!resolved.ok) return;
  // Both legs routed 12 km away: the fee of the store's tariff for them.
  assert.equal(resolved.delivery.outboundDistanceKm, 12);
  const row = (delivery: DeliverySettings, place = store(null)) => ({
    settings: { reservationMode: "request" as const, advanceNoticeMinutes: 0, delivery },
    latitude: place.latitude,
    longitude: place.longitude,
  });
  const confirm = (delivery: DeliverySettings, place = store(null)) =>
    confirmDelivery({
      store: row(delivery, place),
      products: [stage],
      delivery: { outbound: leg, return: leg },
      resolved: resolved.delivery,
      subtotal: 600,
      eligibleSubtotal: 600,
    });

  assert.deepEqual(confirm(withRadius), { ok: true });
  // The radius narrowed below the distance measured: the outbound leg first.
  assert.deepEqual(confirm({ ...withRadius, maximumDistance: 5 }), {
    ok: false,
    error: "errors.deliveryTooFar",
    params: { maxDistance: 5, unit: "km" },
  });
  // The store moved: its legs were measured from elsewhere.
  assert.deepEqual(confirm(withRadius, { ...store(null), latitude: "47.3000000" }), {
    ok: false,
    error: "errors.deliveryTermsChanged",
  });
  // Its tariff changed, or its delivery became included: another fee.
  assert.deepEqual(confirm({ ...withRadius, pricePerKm: 3 }), {
    ok: false,
    error: "errors.deliveryTermsChanged",
  });
  assert.deepEqual(confirm({ ...withRadius, mode: "included" }), {
    ok: false,
    error: "errors.deliveryTermsChanged",
  });
});

test("a store in miles: the fee, the radius and the refusal are in miles, and confirmed in miles only", async (t) => {
  const { resolveDelivery, confirmDelivery } = await loadModule();
  t.after(() => {
    routeKm = 12;
  });
  const inMiles: DeliverySettings = {
    enabled: true,
    mode: "optional",
    distanceUnit: "mi",
    pricePerMile: 2,
    minimumFee: 0,
    maximumDistance: 11,
    freeDeliveryThreshold: null,
  };
  const delivery = { outbound: leg, return: pickupLeg };
  const resolve = (distanceKm: number) => {
    routeKm = distanceKm;
    return resolveDelivery({
      store: store(null),
      settings: inMiles,
      delivery,
      products: [tent],
      subtotal: 600,
    });
  };

  // 10.3 miles at 2.00.
  const resolved = await resolve(16.58);
  assert.ok(resolved.ok);
  assert.equal(resolved.delivery.fee, 20.6);
  assert.equal(resolved.delivery.distanceUnit, "mi");
  assert.equal(resolved.delivery.outboundDistanceKm, 16.58, "kept as measured");

  // 11.18 miles.
  const tooFar = await resolve(18);
  assert.equal(!tooFar.ok && tooFar.error, "errors.deliveryTooFar");
  assert.deepEqual(!tooFar.ok && tooFar.params, { maxDistance: 11, unit: "mi" });

  const confirm = (settings: DeliverySettings) =>
    confirmDelivery({
      store: {
        settings: { reservationMode: "request", advanceNoticeMinutes: 0, delivery: settings },
        latitude: store(null).latitude,
        longitude: store(null).longitude,
      },
      products: [tent],
      delivery,
      resolved: resolved.delivery,
      subtotal: 600,
      eligibleSubtotal: 600,
    });
  assert.deepEqual(confirm(inMiles), { ok: true });
  // Its unit changed meanwhile: refused even at a fee that happens to be the same.
  const { pricePerMile: _, distanceUnit: __, ...terms } = inMiles;
  assert.deepEqual(
    confirm({ ...terms, distanceUnit: "km", pricePerKm: 20.6 / 16.58, maximumDistance: null }),
    { ok: false, error: "errors.deliveryTermsChanged" },
  );
});

test("a delivery confirmed under the locks: a return leg beyond the new radius says so", async () => {
  const { resolveDelivery, confirmDelivery } = await loadModule();
  const withRadius: DeliverySettings = { ...settings, maximumDistance: 30 };
  const outboundAtStore = { outbound: { method: "store" as const }, return: leg };
  const resolved = await resolveDelivery({
    store: store(null),
    settings: withRadius,
    delivery: outboundAtStore,
    products: [chairs],
    subtotal: 600,
  });
  assert.ok(resolved.ok);
  if (!resolved.ok) return;
  const confirmed = confirmDelivery({
    store: {
      settings: {
        reservationMode: "request",
        advanceNoticeMinutes: 0,
        delivery: { ...withRadius, maximumDistance: 5 },
      },
      latitude: store(null).latitude,
      longitude: store(null).longitude,
    },
    products: [chairs],
    delivery: outboundAtStore,
    resolved: resolved.delivery,
    subtotal: 600,
    eligibleSubtotal: 600,
  });
  assert.equal(!confirmed.ok && confirmed.error, "errors.returnAddressTooFar");
});

test("a distance offered on each leg: free within it, the rest charged beyond, the radius unchanged", async () => {
  const { resolveDelivery, confirmDelivery } = await loadModule();
  // Both legs are routed 12 km away.
  const feeWith = async (overrides: Partial<Omit<DeliverySettings, "distanceUnit">>) => {
    const result = await resolveDelivery({
      store: store(null),
      settings: { ...settings, pricePerKm: 5, minimumFee: 0, ...overrides },
      delivery: { outbound: leg, return: leg },
      products: [tent],
      subtotal: 600,
    });
    return result.ok ? result.delivery.fee : result.error;
  };
  assert.equal(await feeWith({}), 120);
  assert.equal(await feeWith({ freeDistance: 10 }), 20);
  assert.equal(await feeWith({ freeDistance: 10, minimumFee: 25 }), 50);
  assert.equal(await feeWith({ freeDistance: 12 }), 0);
  assert.equal(await feeWith({ freeDistance: 50, maximumDistance: 5 }), "errors.deliveryTooFar");

  // Offered while the customer was paying: another fee, to confirm again.
  const resolved = await resolveDelivery({
    store: store(null),
    settings,
    delivery: { outbound: leg, return: leg },
    products: [tent],
    subtotal: 600,
  });
  assert.ok(resolved.ok);
  if (!resolved.ok) return;
  const confirm = (delivery: DeliverySettings) =>
    confirmDelivery({
      store: {
        settings: { reservationMode: "request", advanceNoticeMinutes: 0, delivery },
        latitude: store(null).latitude,
        longitude: store(null).longitude,
      },
      products: [tent],
      delivery: { outbound: leg, return: leg },
      resolved: resolved.delivery,
      subtotal: 600,
      eligibleSubtotal: 600,
    });
  assert.deepEqual(confirm({ ...settings, freeDistance: null }), { ok: true });
  assert.deepEqual(confirm({ ...settings, freeDistance: 12 }), {
    ok: false,
    error: "errors.deliveryTermsChanged",
  });
});
