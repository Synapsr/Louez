import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";
import { distanceInUnit, distanceToKm, getDistanceUnit, toMeasuredKm } from "@louez/utils";

import {
  calculateDistanceFee,
  calculateHaversineDistance,
  calculateLegFee,
  calculateTotalDeliveryFee,
  validateDelivery,
} from "./geo";

// The distance the customer reads, times the price the store typed, is the
// fee: nothing is rounded or converted in between.

const FEES = {
  enabled: true,
  mode: "optional",
  minimumFee: 0,
  freeDeliveryThreshold: null,
} as const;
const inMiles: DeliverySettings = {
  ...FEES,
  distanceUnit: "mi",
  pricePerMile: 2,
  maximumDistance: 25,
};
const inKm: DeliverySettings = { ...FEES, pricePerKm: 1.5, maximumDistance: 30 };

/** What the routing service answers for a trip of this many miles: kilometres, to the metre. */
const routedMiles = (miles: number) => toMeasuredKm(distanceToKm(miles, "mi"));

test("a price per mile times the miles shown is the exact fee", () => {
  for (const [miles, fee] of [
    [10, 20],
    [10.3, 20.6],
    [0.5, 1],
    [24.99, 49.98],
  ] as const) {
    const measuredKm = routedMiles(miles);
    assert.equal(distanceInUnit(measuredKm, "mi"), miles, "the distance shown");
    assert.equal(calculateLegFee(measuredKm, inMiles), fee, `${miles} mi`);
  }
});

test("16,104 metres are past 10 miles, and priced as the 10.01 miles they are", () => {
  const measuredKm = 16.104;
  assert.deepEqual(validateDelivery(measuredKm, { ...inMiles, maximumDistance: 10 }), {
    valid: false,
    errorKey: "errors.deliveryTooFar",
    errorParams: { maxDistance: 10, unit: "mi" },
  });
  assert.equal(calculateLegFee(measuredKm, inMiles), 20.02);
});

test("a distance as the crow flies is measured to the metre", () => {
  const north = (km: number) => 47.2125 + (km / 6371) * (180 / Math.PI);
  assert.equal(calculateHaversineDistance(47.2125, -1.5592, north(16.1044), -1.5592), 16.104);
  assert.equal(calculateHaversineDistance(47.2125, -1.5592, north(16.1036), -1.5592), 16.104);
  assert.equal(calculateHaversineDistance(47.2125, 0, 47.2125, 0), 0);
});

test("a distance in the store's unit costs what the leg measured at that distance costs", () => {
  // Fees that fall on half a cent, where two roundings would part.
  for (const settings of [
    { ...inKm, pricePerKm: 1.5 },
    { ...inKm, pricePerKm: 1.15, minimumFee: 3.35 },
    { ...inMiles, pricePerMile: 1.35 },
    { ...inMiles, pricePerMile: 2.41, minimumFee: 10 },
  ] satisfies DeliverySettings[]) {
    for (let hundredths = 5; hundredths <= 3000; hundredths += 5) {
      const distance = hundredths / 100;
      const unit = getDistanceUnit(settings);
      const fee = calculateDistanceFee(distance, settings);
      assert.equal(fee, calculateLegFee(distanceToKm(distance, unit), settings), `${distance}`);
      assert.equal(fee, Number(fee.toFixed(2)), "to the cent");
    }
  }
});

test("both legs in miles are added, each with its own minimum fee", () => {
  const settings: DeliverySettings = { ...inMiles, minimumFee: 5 };
  assert.deepEqual(calculateTotalDeliveryFee(routedMiles(10), routedMiles(1), settings, 100), {
    outboundFee: 20,
    returnFee: 5,
    totalFee: 25,
  });
});

test("the maximum distance is compared in the store's unit", () => {
  assert.deepEqual(validateDelivery(routedMiles(25), inMiles), { valid: true });
  // 25.1 miles: past 25 miles, though the store in kilometres would say 40.
  assert.deepEqual(validateDelivery(routedMiles(25.1), inMiles), {
    valid: false,
    errorKey: "errors.deliveryTooFar",
    errorParams: { maxDistance: 25, unit: "mi" },
  });
  // 30 km is 18.64 mi: in reach of a store in miles, and just in reach in kilometres.
  assert.equal(validateDelivery(30, inMiles).valid, true);
  assert.equal(validateDelivery(30, inKm).valid, true);
  assert.deepEqual(validateDelivery(30.01, inKm), {
    valid: false,
    errorKey: "errors.deliveryTooFar",
    errorParams: { maxDistance: 30, unit: "km" },
  });
});

test("a store in kilometres is priced as before", () => {
  assert.equal(calculateLegFee(12, inKm), 18);
  assert.equal(calculateLegFee(12.34, inKm), 18.51);
  assert.equal(calculateLegFee(12, { ...inKm, distanceUnit: "km" }), 18);
});
