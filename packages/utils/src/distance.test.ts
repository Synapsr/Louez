import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  convertDistanceTerms,
  DISTANCE_TERMS_LIMITS,
  distanceInUnit,
  distanceToKm,
  formatDistance,
  formatDistanceUnit,
  getDefaultDistanceUnit,
  getDistanceUnit,
  getPricePerDistanceUnit,
  toDistanceRate,
  toMeasuredKm,
} from "./distance";

test("a new store starts in miles in the United States and the United Kingdom, in kilometres elsewhere", () => {
  assert.equal(getDefaultDistanceUnit("US"), "mi");
  assert.equal(getDefaultDistanceUnit("GB"), "mi");
  for (const country of ["FR", "BE", "CA", "IE", "AU"]) {
    assert.equal(getDefaultDistanceUnit(country), "km", country);
  }
});

test("a store that never chose a unit is in kilometres", () => {
  assert.equal(getDistanceUnit(undefined), "km");
  assert.equal(getDistanceUnit({}), "km");
  assert.equal(getDistanceUnit({ distanceUnit: "mi" }), "mi");
});

test("a price stays the one typed, in its unit", () => {
  assert.equal(getPricePerDistanceUnit(toDistanceRate("mi", 2)), 2);
  assert.equal(getPricePerDistanceUnit(toDistanceRate("km", 1.25)), 1.25);
  assert.equal(getPricePerDistanceUnit({ pricePerKm: 0.8 }), 0.8);
});

describe("a measured distance", () => {
  test("reads to the hundredth in the store's unit", () => {
    assert.equal(distanceInUnit(16.09344, "mi"), 10);
    assert.equal(distanceInUnit(16.5762432, "mi"), 10.3);
    assert.equal(distanceInUnit(12.345, "km"), 12.35);
    assert.equal(distanceInUnit(0, "mi"), 0);
  });

  test("is rounded once: 16,104 metres are 10.01 miles, not the 10 miles of 16.10 km", () => {
    assert.equal(toMeasuredKm(16_104 / 1000), 16.104);
    assert.equal(distanceInUnit(toMeasuredKm(16_104 / 1000), "mi"), 10.01);
    assert.equal(distanceInUnit(16.104, "km"), 16.1);
  });

  test("a reach typed in miles is the same reach in kilometres", () => {
    assert.equal(distanceToKm(10, "km"), 10);
    assert.equal(distanceToKm(10, "mi"), 16.09344);
    assert.equal(distanceInUnit(distanceToKm(25, "mi"), "mi"), 25);
  });
});

describe("terms converted to another unit", () => {
  const terms = {
    distanceUnit: "km",
    pricePerDistanceUnit: 1.5,
    maximumDistance: 30,
    freeDistance: 10,
  } as const;

  test("keep the same reach and price, to the hundredth", () => {
    assert.deepEqual(convertDistanceTerms(terms, "mi"), {
      distanceUnit: "mi",
      pricePerDistanceUnit: 2.41,
      maximumDistance: 18.64,
      freeDistance: 6.21,
    });
    assert.deepEqual(
      convertDistanceTerms(
        { distanceUnit: "mi", pricePerDistanceUnit: 2, maximumDistance: 10, freeDistance: 6 },
        "km",
      ),
      {
        distanceUnit: "km",
        pricePerDistanceUnit: 1.24,
        maximumDistance: 16.09,
        freeDistance: 9.66,
      },
    );
  });

  test("stay within what the store may set, so that they can be saved", () => {
    const { pricePerDistanceUnit, maximumDistance, freeDistance } = DISTANCE_TERMS_LIMITS;
    for (const unit of ["km", "mi"] as const) {
      const other = unit === "km" ? "mi" : "km";
      for (const price of [0, 0.01, 1, pricePerDistanceUnit.max]) {
        for (const distance of [maximumDistance.min, 0.5, 1, maximumDistance.max]) {
          const converted = convertDistanceTerms(
            {
              distanceUnit: unit,
              pricePerDistanceUnit: price,
              maximumDistance: distance,
              freeDistance: distance,
            },
            other,
          );
          const terms = `${price}/${unit}, ${distance} ${unit}`;
          assert.ok(converted.pricePerDistanceUnit >= 0, terms);
          assert.ok(converted.pricePerDistanceUnit <= pricePerDistanceUnit.max, terms);
          assert.ok(converted.maximumDistance! >= maximumDistance.min, terms);
          assert.ok(converted.maximumDistance! <= maximumDistance.max, terms);
          assert.ok(converted.freeDistance! <= freeDistance.max, terms);
        }
      }
    }
    // A short radius keeps its reach.
    assert.equal(
      convertDistanceTerms({ ...terms, maximumDistance: 1 }, "mi").maximumDistance,
      0.62,
    );
  });

  test("no maximum stays no maximum, no free distance none, and the same unit changes nothing", () => {
    const none = convertDistanceTerms(
      { ...terms, maximumDistance: null, freeDistance: null },
      "mi",
    );
    assert.equal(none.maximumDistance, null);
    assert.equal(none.freeDistance, null);
    assert.deepEqual(convertDistanceTerms(terms, "km"), terms);
  });
});

test("a distance is written as its reader writes it", () => {
  assert.equal(formatDistance(10.3, "mi", "en"), "10.3 mi");
  assert.equal(formatDistance(12, "km", "en"), "12 km");
  assert.equal(formatDistance(12.345, "km", "en", 1), "12.3 km");
  assert.match(formatDistance(10.3, "km", "fr"), /^10,3\skm$/);
  assert.equal(formatDistanceUnit("km", "en"), "km");
  assert.equal(formatDistanceUnit("mi", "en"), "mi");
  assert.equal(formatDistanceUnit("km", "ru"), "км");
});
