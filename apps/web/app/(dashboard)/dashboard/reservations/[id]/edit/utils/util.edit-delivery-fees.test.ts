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
    storedFee: 30,
    subtotal: 100,
    isRepriced: false,
    ...overrides,
  });

test("nothing changed: the stored fee, though the store offers a distance since", () => {
  assert.deepEqual(resolve(), { outboundFee: 30, returnFee: 0, totalFee: 30, isIncluded: false });
  assert.deepEqual(resolve({ legs: { outbound: atStore, inbound: at(20) } }), {
    outboundFee: 0,
    returnFee: 30,
    totalFee: 30,
    isIncluded: false,
  });
});

test("something changed: today's tariff", () => {
  assert.equal(resolve({ isRepriced: true }).totalFee, 15);
  const free = resolve({ isRepriced: true, legs: { outbound: at(8), inbound: at(30) } });
  assert.deepEqual(free, { outboundFee: 0, returnFee: 30, totalFee: 30, isIncluded: false });
});

test("two delivered legs share one stored fee: never split, even when today's tariff adds up to it", () => {
  const legs = { outbound: at(8), inbound: at(30) };
  // Today's tariff gives 0 + 30: the reservation may have been booked at 15 + 15.
  for (const storedFee of [57, 30]) {
    assert.deepEqual(resolve({ legs, storedFee }), {
      outboundFee: null,
      returnFee: null,
      totalFee: storedFee,
      isIncluded: false,
    });
  }
  // Nothing paid: both are free.
  assert.deepEqual(resolve({ legs, storedFee: 0 }), {
    outboundFee: 0,
    returnFee: 0,
    totalFee: 0,
    isIncluded: false,
  });
});

test("a store that includes delivery since keeps the fee of the reservation until it is changed", () => {
  const settings: DeliverySettings = { ...SETTINGS, mode: "included" };
  assert.deepEqual(resolve({ settings }), {
    outboundFee: 30,
    returnFee: 0,
    totalFee: 30,
    isIncluded: false,
  });
  assert.deepEqual(resolve({ settings, isRepriced: true }), {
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
