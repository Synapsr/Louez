import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import {
  acceptsDeliveryDistance,
  refuseDeliveryDistances,
  resolveDeliveryFee,
} from "./util.delivery-beyond-range";

const IN_MILES: DeliverySettings = {
  enabled: true,
  mode: "optional",
  distanceUnit: "mi",
  pricePerMile: 2,
  minimumFee: 0,
  maximumDistance: 10,
  freeDeliveryThreshold: null,
};

describe("a delivery past the maximum distance", () => {
  test("within reach, the check passes with or without an override", () => {
    assert.equal(acceptsDeliveryDistance({ valid: true }, undefined), true);
    assert.equal(acceptsDeliveryDistance({ valid: true }, 12), true);
  });

  test("too far is refused unless the owner set a fee", () => {
    const tooFar = { valid: false, errorKey: "errors.deliveryTooFar" };
    assert.equal(acceptsDeliveryDistance(tooFar, undefined), false);
    assert.equal(acceptsDeliveryDistance(tooFar, 0), true);
    assert.equal(acceptsDeliveryDistance(tooFar, 45), true);
  });

  test("a store that does not deliver still refuses, override or not", () => {
    const disabled = { valid: false, errorKey: "errors.deliveryNotEnabled" };
    assert.equal(acceptsDeliveryDistance(disabled, 45), false);
  });

  test("either leg past the maximum is refused under its own message, with the store's maximum", () => {
    const refuse = (outboundDistanceKm: number | null, returnDistanceKm: number | null) =>
      refuseDeliveryDistances({ outboundDistanceKm, returnDistanceKm, settings: IN_MILES });
    const errorParams = { maxDistance: 10, unit: "mi" };
    assert.equal(refuse(16.093, 16.093), null, "10 miles");
    assert.equal(refuse(null, null), null, "nothing to deliver");
    assert.deepEqual(refuse(16.104, 3), { error: "errors.deliveryTooFar", errorParams });
    assert.deepEqual(refuse(3, 16.104), { error: "errors.returnAddressTooFar", errorParams });
    assert.deepEqual(refuse(null, 16.104), { error: "errors.returnAddressTooFar", errorParams });
  });

  test("the owner's fee lets both legs past the maximum, never past a delivery turned off", () => {
    const far = { outboundDistanceKm: 50, returnDistanceKm: 50, beyondRangeFee: 45 };
    assert.equal(refuseDeliveryDistances({ ...far, settings: IN_MILES }), null);
    for (const settings of [{ ...IN_MILES, enabled: false }, undefined]) {
      assert.deepEqual(refuseDeliveryDistances({ ...far, settings }), {
        error: "errors.deliveryNotEnabled",
      });
    }
  });

  test("the owner's fee replaces the computed one, only when something is delivered", () => {
    const computedFee = () => 30;
    assert.equal(resolveDeliveryFee({ hasAnyDelivery: true, beyondRangeFee: 45, computedFee }), 45);
    assert.equal(resolveDeliveryFee({ hasAnyDelivery: true, beyondRangeFee: 0, computedFee }), 0);
    assert.equal(
      resolveDeliveryFee({ hasAnyDelivery: true, beyondRangeFee: undefined, computedFee }),
      30,
    );
    assert.equal(resolveDeliveryFee({ hasAnyDelivery: false, beyondRangeFee: 45, computedFee }), 0);
  });
});
