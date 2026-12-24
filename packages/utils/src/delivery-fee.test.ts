import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import {
  automaticDeliveryFee,
  calculateDistanceFee,
  calculateLegFee,
  chargesDelivery,
  calculateTotalDeliveryFee,
  deliveryPriceBeforeAddress,
  isDeliveryOrderAmountEligible,
  isFreeDelivery,
  resolveDeliveryFee,
  validateDelivery,
} from "./delivery-fee";
import { distanceInUnit, distanceToKm, getDistanceUnit, toMeasuredKm } from "./distance";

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

// The distance offered on each leg: free up to it, then only the rest is
// charged, at the minimum fee or above. Without one, nothing changes.

type TariffOverrides = Partial<Omit<DeliverySettings, "distanceUnit">>;

const settings = (overrides: TariffOverrides = {}): DeliverySettings => ({
  ...FEES,
  pricePerKm: 1.5,
  minimumFee: 15,
  maximumDistance: null,
  ...overrides,
});
const OFFERED = settings({ freeDistance: 10 });

for (const [distance, fee] of [
  [0, 0],
  [8, 0],
  [10, 0],
  [10.01, 15],
  [20, 15],
  [30, 30],
  [30.4, 30.6],
] as const) {
  test(`with 10 km offered, a leg of ${distance} km costs ${fee}`, () => {
    assert.equal(calculateLegFee(distance, OFFERED), fee);
  });
}

test("each leg has its own free distance", () => {
  assert.deepEqual(calculateTotalDeliveryFee(8, 30, OFFERED, 100), {
    outboundFee: 0,
    returnFee: 30,
    totalFee: 30,
  });
  // 16 km in all, 8 km each way: both are free.
  assert.equal(calculateTotalDeliveryFee(8, 8, OFFERED, 100).totalFee, 0);
  assert.equal(calculateTotalDeliveryFee(null, 30, OFFERED, 100).totalFee, 30);
});

test("an order that reached the free delivery amount pays nothing, whatever the distance", () => {
  const free = settings({ freeDistance: 10, freeDeliveryThreshold: 100 });
  assert.equal(calculateTotalDeliveryFee(30, 30, free, 100).totalFee, 0);
  assert.equal(calculateTotalDeliveryFee(30, 30, free, 99.99).totalFee, 60);
});

test("null, 0 and no free distance at all price as before it existed", () => {
  for (const offered of [{}, { freeDistance: null }, { freeDistance: 0 }]) {
    const none = settings(offered);
    assert.equal(calculateLegFee(0, none), 15);
    assert.equal(calculateLegFee(8, none), 15);
    assert.equal(calculateLegFee(12, none), 18);
    assert.equal(calculateTotalDeliveryFee(12, 30, none, 100).totalFee, 63);
  }
});

test("the maximum distance reads the real distance, not the rest charged", () => {
  const nearby = settings({ freeDistance: 10, maximumDistance: 25 });
  assert.equal(validateDelivery(25, nearby).valid, true);
  assert.equal(validateDelivery(30, nearby).valid, false);
  assert.equal(validateDelivery(30, { ...nearby, freeDistance: 50 }).valid, false);
});

test("half a cent rounds up, whatever a float makes of it", () => {
  // 6.77 km at 1.50 is 10.155: the floats alone gave 10.15.
  const offered = settings({ freeDistance: 10, minimumFee: 0 });
  assert.equal(calculateLegFee(16.77, offered), 10.16);
  // Every hundredth of a km, against the exact amount in whole numbers.
  for (let hundredths = 1001; hundredths <= 6000; hundredths++) {
    const exactTenThousandths = (hundredths - 1000) * 150;
    assert.equal(
      calculateLegFee(hundredths / 100, offered),
      Math.floor((exactTenThousandths + 50) / 100) / 100,
      `${hundredths / 100} km`,
    );
  }
});

test("a price per kilometre with four decimals counts them all", () => {
  assert.equal(calculateLegFee(100, { ...inKm, pricePerKm: 0.1234 }), 12.34);
});

test("the amounts are compared to the cent, as the server totals them", () => {
  // 20.299999999999997 in floats.
  const subtotal = 10.1 + 10.2;
  assert.ok(subtotal < 20.3);
  const free = settings({ freeDeliveryThreshold: 20.3, minimumOrderAmountForDelivery: 20.3 });
  assert.equal(isFreeDelivery(subtotal, free), true);
  assert.equal(calculateTotalDeliveryFee(30, 30, free, subtotal).totalFee, 0);
  assert.equal(isDeliveryOrderAmountEligible(subtotal, free, "optional"), true);
  assert.equal(isFreeDelivery(20.29, free), false);
  assert.equal(isDeliveryOrderAmountEligible(20.29, free, "optional"), false);
});

test("a free distance in miles is counted in the miles the customer reads", () => {
  const offered: DeliverySettings = { ...inMiles, minimumFee: 5, freeDistance: 6 };
  for (const [miles, fee] of [
    [6, 0],
    [6.01, 5],
    [8.5, 5],
    [10.3, 8.6],
  ] as const) {
    assert.equal(calculateLegFee(routedMiles(miles), offered), fee, `${miles} mi`);
    assert.equal(calculateDistanceFee(miles, offered), fee, `${miles} mi`);
  }
  // 9.66 km are the 6 miles offered; to a store in kilometres, 3.66 km past its 6.
  assert.equal(calculateLegFee(9.66, offered), 0);
  assert.equal(calculateLegFee(9.66, { ...inKm, freeDistance: 6 }), 5.49);
  assert.deepEqual(calculateTotalDeliveryFee(routedMiles(5), routedMiles(26), offered, 100), {
    outboundFee: 0,
    returnFee: 40,
    totalFee: 40,
  });
});

test("what the rates ask: both legs, nothing where delivery is included, off or unknown", () => {
  const legs = { outboundKm: 20, returnKm: 30 };
  assert.equal(automaticDeliveryFee(legs, OFFERED, 100), 45);
  assert.equal(automaticDeliveryFee({ outboundKm: null, returnKm: 30 }, OFFERED, 100), 30);
  assert.equal(automaticDeliveryFee(legs, { ...OFFERED, mode: "included" }, 100), 0);
  assert.equal(automaticDeliveryFee(legs, { ...OFFERED, enabled: false }, 100), 0);
  assert.equal(automaticDeliveryFee(legs, undefined, 100), 0);
  assert.equal(automaticDeliveryFee(legs, settings({ freeDeliveryThreshold: 100 }), 100), 0);
});

test("rates that could ask nothing, however far: off, included, free of everything or by the order", () => {
  for (const [name, rates, charges] of [
    ["the store's rates", settings(), true],
    ["no settings", undefined, false],
    ["off", settings({ enabled: false }), false],
    ["included", settings({ mode: "included" }), false],
    ["required", settings({ mode: "required" }), true],
    ["no price, no minimum", { ...inKm, pricePerKm: 0 }, false],
    ["no price per mile, no minimum", { ...inMiles, pricePerMile: 0 }, false],
    ["no price, a minimum", { ...inKm, pricePerKm: 0, minimumFee: 15 }, true],
    ["a price, no minimum", { ...inKm, pricePerKm: 0.0001 }, true],
    ["a minimum under half a cent", { ...inKm, pricePerKm: 0, minimumFee: 0.004 }, false],
    ["the free amount reached", settings({ freeDeliveryThreshold: 100 }), false],
    ["free from 0", settings({ freeDeliveryThreshold: 0 }), false],
    ["the free amount missed by a cent", settings({ freeDeliveryThreshold: 100.01 }), true],
    ["a first distance offered", OFFERED, true],
  ] satisfies Array<[string, DeliverySettings | undefined, boolean]>) {
    assert.equal(chargesDelivery(rates, 100), charges, name);
    // Where they could ask nothing, they ask nothing over a long route either.
    if (!charges) {
      assert.equal(automaticDeliveryFee({ outboundKm: 900, returnKm: 900 }, rates, 100), 0, name);
    }
  }
});

test("an amount set by hand comes before the rates, and goes with the last leg to an address", () => {
  const automaticFee = () => 45;
  assert.deepEqual(resolveDeliveryFee({ hasAddressLeg: true, manualFee: null, automaticFee }), {
    fee: 45,
    isManual: false,
  });
  for (const manualFee of [0, 12.5]) {
    assert.deepEqual(resolveDeliveryFee({ hasAddressLeg: true, manualFee, automaticFee }), {
      fee: manualFee,
      isManual: true,
    });
    assert.deepEqual(resolveDeliveryFee({ hasAddressLeg: false, manualFee, automaticFee }), {
      fee: 0,
      isManual: false,
    });
  }
});

test("the price before an address: free when no distance could cost anything, then the distance offered, then the rate", () => {
  const price = (overrides: TariffOverrides, order = 100) =>
    deliveryPriceBeforeAddress(settings(overrides), order);
  assert.deepEqual(price({}), { kind: "rate", pricePerUnit: 1.5 });
  assert.deepEqual(price({ freeDistance: 10 }), { kind: "freeDistance", distance: 10 });
  assert.deepEqual(price({ freeDistance: 0 }), { kind: "rate", pricePerUnit: 1.5 });
  // The amount it is free from: reached, not yet, or nothing at all.
  assert.deepEqual(price({ freeDeliveryThreshold: 100, freeDistance: 10 }), { kind: "free" });
  assert.deepEqual(price({ freeDeliveryThreshold: 100, freeDistance: 10 }, 99.99), {
    kind: "freeDistance",
    distance: 10,
  });
  assert.deepEqual(price({ freeDeliveryThreshold: 0 }, 0), { kind: "free" });
  // Included comes before all of it.
  assert.deepEqual(price({ mode: "included", freeDeliveryThreshold: 0 }), { kind: "included" });

  const noRate = { ...settings(), pricePerKm: 0 };
  assert.deepEqual(deliveryPriceBeforeAddress(noRate, 0), { kind: "flat", fee: 15 });
  assert.deepEqual(deliveryPriceBeforeAddress({ ...noRate, minimumFee: 0 }, 0), { kind: "free" });
  assert.deepEqual(deliveryPriceBeforeAddress({ ...noRate, freeDistance: 10 }, 0), {
    kind: "freeDistance",
    distance: 10,
  });
  assert.deepEqual(deliveryPriceBeforeAddress({ ...inMiles, freeDistance: 6 }, 0), {
    kind: "freeDistance",
    distance: 6,
  });
  assert.deepEqual(deliveryPriceBeforeAddress(inMiles, 0), { kind: "rate", pricePerUnit: 2 });
});

test("a minimum of half a cent rounds up, as an amount does", () => {
  for (const [minimumFee, fee] of [
    [1.005, 1.01],
    [2.675, 2.68],
    [1.0049, 1],
    [0.004, 0],
  ] as const) {
    const charged: DeliverySettings = {
      ...settings({ minimumFee }),
      distanceUnit: "km",
      pricePerKm: 0,
    };
    assert.equal(calculateLegFee(20, charged), fee, `${minimumFee}`);
    assert.deepEqual(
      deliveryPriceBeforeAddress(charged, 0),
      fee === 0 ? { kind: "free" } : { kind: "flat", fee },
      "announced as it is charged",
    );
  }
  // Its rate asks 1.00 for 0.67 km at 1.50.
  assert.equal(calculateLegFee(0.67, settings({ freeDistance: 0, minimumFee: 1.005 })), 1.01);
});
