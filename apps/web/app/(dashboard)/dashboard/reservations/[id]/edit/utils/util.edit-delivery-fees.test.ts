import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import type { EditedDeliveryLeg } from "../hooks/use-edit-reservation-delivery";
import type { ReservationDelivery } from "../types";
import { haveDeliveryLegsChanged, resolveEditDeliveryFees } from "./util.edit-delivery-fees";

// A reservation keeps the delivery fee it stores until the edit changes
// something that prices it, whatever the store's settings have become.

const SETTINGS: DeliverySettings = {
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  freeDistance: 10,
  minimumFee: 15,
  maximumDistance: null,
  freeDeliveryThreshold: null,
};
const NOWHERE = {
  address: "",
  city: "",
  postalCode: "",
  country: "FR",
  latitude: null,
  longitude: null,
};
const PLACE = { ...NOWHERE, address: "8 rue de Siam, Brest", latitude: 48.39, longitude: -4.48 };
const atStore: EditedDeliveryLeg = {
  method: "store",
  locationId: null,
  address: NOWHERE,
  distance: null,
  error: null,
};
const at = (distance: number): EditedDeliveryLeg => ({
  ...atStore,
  method: "address",
  address: PLACE,
  distance,
});
const resolve = (overrides: Partial<Parameters<typeof resolveEditDeliveryFees>[0]> = {}) =>
  resolveEditDeliveryFees({
    settings: SETTINGS,
    legs: { outbound: at(20), inbound: atStore },
    stored: { fee: 30, isManual: false },
    manualFee: null,
    subtotal: 100,
    isRepriced: false,
    ...overrides,
  });

/** The fees shown, beside what the store's rates would ask. */
const shown = (overrides?: Parameters<typeof resolve>[0]) => {
  const { automaticFee: _, isManual, ...fees } = resolve(overrides);
  assert.equal(isManual, false);
  return fees;
};

test("nothing changed: the stored fee, though the store offers a distance since", () => {
  assert.deepEqual(shown(), { outboundFee: 30, returnFee: 0, totalFee: 30, isIncluded: false });
  assert.deepEqual(shown({ legs: { outbound: atStore, inbound: at(20) } }), {
    outboundFee: 0,
    returnFee: 30,
    totalFee: 30,
    isIncluded: false,
  });
});

test("something changed: today's tariff", () => {
  assert.equal(resolve({ isRepriced: true }).totalFee, 15);
  const free = shown({ isRepriced: true, legs: { outbound: at(8), inbound: at(30) } });
  assert.deepEqual(free, { outboundFee: 0, returnFee: 30, totalFee: 30, isIncluded: false });
});

test("two delivered legs share one stored fee: never split, even when today's tariff adds up to it", () => {
  const legs = { outbound: at(8), inbound: at(30) };
  // Today's tariff gives 0 + 30: the reservation may have been booked at 15 + 15.
  for (const storedFee of [57, 30]) {
    assert.deepEqual(shown({ legs, stored: { fee: storedFee, isManual: false } }), {
      outboundFee: null,
      returnFee: null,
      totalFee: storedFee,
      isIncluded: false,
    });
  }
  // Nothing paid: both are free.
  assert.deepEqual(shown({ legs, stored: { fee: 0, isManual: false } }), {
    outboundFee: 0,
    returnFee: 0,
    totalFee: 0,
    isIncluded: false,
  });
});

test("a store that includes delivery since keeps the fee of the reservation until it is changed", () => {
  const settings: DeliverySettings = { ...SETTINGS, mode: "included" };
  assert.deepEqual(shown({ settings }), {
    outboundFee: 30,
    returnFee: 0,
    totalFee: 30,
    isIncluded: false,
  });
  assert.deepEqual(shown({ settings, isRepriced: true }), {
    outboundFee: 0,
    returnFee: 0,
    totalFee: 0,
    isIncluded: true,
  });
});

test("without a delivery section the edit sends no legs: the stored fee stays", () => {
  assert.equal(resolve({ settings: undefined, isRepriced: true }).totalFee, 30);
});

test("a store that no longer delivers charges nothing once the edit prices again", () => {
  const settings: DeliverySettings = { ...SETTINGS, enabled: false };
  assert.equal(resolve({ settings }).totalFee, 30);
  assert.equal(resolve({ settings, isRepriced: true }).totalFee, 0);
});

test("the legs are changed by their method, their location or their place", () => {
  const stored: ReservationDelivery = {
    outboundMethod: "address",
    returnMethod: "store",
    pickupLocationId: null,
    returnLocationId: null,
    pickupLocationSnapshot: null,
    returnLocationSnapshot: null,
    deliveryAddress: PLACE.address,
    deliveryCity: null,
    deliveryPostalCode: null,
    deliveryCountry: null,
    deliveryLatitude: "48.3900000",
    deliveryLongitude: "-4.4800000",
    deliveryDistanceKm: "20.00",
    deliveryFeeManual: false,
    deliveryFee: "30.00",
    returnAddress: null,
    returnCity: null,
    returnPostalCode: null,
    returnCountry: null,
    returnLatitude: null,
    returnLongitude: null,
    returnDistanceKm: null,
  };
  const changed = (outbound: EditedDeliveryLeg, inbound: EditedDeliveryLeg = atStore) =>
    haveDeliveryLegsChanged({ outbound, inbound }, stored);
  assert.equal(changed(at(20)), false);
  assert.equal(changed(at(21)), false, "a route measured again is no change");
  assert.equal(changed(atStore), true);
  assert.equal(changed(at(20), at(8)), true);
  assert.equal(changed(at(20), { ...atStore, locationId: "loc" }), true);
  assert.equal(changed({ ...at(20), address: { ...PLACE, latitude: 48.4 } }), true);
  assert.equal(changed({ ...at(20), address: { ...PLACE, address: "9 rue de Siam" } }), true);
});

test("an amount set by hand comes before every rate, and stays whatever changes", () => {
  const typed = { stored: { fee: 30, isManual: true }, manualFee: 30 };
  for (const overrides of [
    {},
    { isRepriced: true },
    { legs: { outbound: at(200), inbound: at(80) }, isRepriced: true },
    { settings: { ...SETTINGS, freeDeliveryThreshold: 0 }, isRepriced: true },
    { settings: { ...SETTINGS, mode: "included" as const }, isRepriced: true },
  ]) {
    const { automaticFee: _, ...fees } = resolve({ ...typed, ...overrides });
    // One amount for both legs: neither has its own.
    assert.deepEqual(fees, {
      outboundFee: null,
      returnFee: null,
      totalFee: 30,
      isManual: true,
      isIncluded: false,
    });
  }
  // What the rates would ask follows the edit all along.
  assert.equal(resolve(typed).automaticFee, 15);
  assert.equal(
    resolve({ ...typed, legs: { outbound: at(30), inbound: atStore } }).automaticFee,
    30,
  );
  assert.equal(resolve({ ...typed, subtotal: 100, settings: undefined }).automaticFee, 0);
});

test("0 set by hand offers the delivery the rates would charge", () => {
  const offered = resolve({ manualFee: 0 });
  assert.equal(offered.totalFee, 0);
  assert.equal(offered.isManual, true);
  assert.equal(offered.automaticFee, 15);
});

test("given back to the rates, it is worked out again though nothing else changed", () => {
  const back = resolve({ stored: { fee: 0, isManual: true }, manualFee: null });
  assert.equal(back.totalFee, 15);
  assert.equal(back.outboundFee, 15);
  assert.equal(back.isManual, false);
});

test("with no leg to an address left, nothing is set by hand and nothing is paid", () => {
  const gone = resolve({
    stored: { fee: 30, isManual: true },
    manualFee: 30,
    legs: { outbound: atStore, inbound: atStore },
    isRepriced: true,
  });
  assert.equal(gone.totalFee, 0);
  assert.equal(gone.isManual, false);
});

test("the store delivers no more: an amount set by hand stays, and going back asks nothing", () => {
  const off = { settings: undefined, isRepriced: true };
  // No leg is sent: the server keeps the stored fee, whatever else changes.
  assert.equal(resolve(off).totalFee, 30);
  assert.deepEqual(resolve({ ...off, manualFee: 12 }), {
    outboundFee: null,
    returnFee: null,
    totalFee: 12,
    isManual: true,
    automaticFee: 0,
    isIncluded: false,
  });
  // What the reservation stores was set by hand: given back, the rates ask nothing now.
  const back = resolve({ settings: undefined, stored: { fee: 12, isManual: true } });
  assert.deepEqual([back.totalFee, back.isManual, back.isIncluded], [0, false, false]);
});
