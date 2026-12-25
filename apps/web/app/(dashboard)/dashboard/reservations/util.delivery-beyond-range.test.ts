import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { DeliverySettings } from "@louez/types";

import { acceptsDeliveryDistance, refuseDeliveryDistances } from "./util.delivery-beyond-range";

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
    assert.equal(acceptsDeliveryDistance({ valid: true }, true), true);
  });

  test("too far is refused unless the owner accepts it", () => {
    const tooFar = { valid: false, errorKey: "errors.deliveryTooFar" };
    assert.equal(acceptsDeliveryDistance(tooFar, undefined), false);
    assert.equal(acceptsDeliveryDistance(tooFar, false), false);
    assert.equal(acceptsDeliveryDistance(tooFar, true), true);
  });

  test("a store that does not deliver still refuses, override or not", () => {
    const disabled = { valid: false, errorKey: "errors.deliveryNotEnabled" };
    assert.equal(acceptsDeliveryDistance(disabled, true), false);
  });

  test("either leg past the maximum is refused under its own message, with the store's maximum", () => {
    const refuse = (outboundKm: number | null, returnKm: number | null) =>
      refuseDeliveryDistances({
        outboundLeg: outboundKm === null ? null : { distanceKm: outboundKm, moved: true },
        returnLeg: returnKm === null ? null : { distanceKm: returnKm, moved: true },
        settings: IN_MILES,
      });
    const errorParams = { maxDistance: 10, unit: "mi" };
    assert.equal(refuse(16.093, 16.093), null, "10 miles");
    assert.equal(refuse(null, null), null, "nothing to deliver");
    assert.deepEqual(refuse(16.104, 3), { error: "errors.deliveryTooFar", errorParams });
    assert.deepEqual(refuse(3, 16.104), { error: "errors.returnAddressTooFar", errorParams });
    assert.deepEqual(refuse(null, 16.104), { error: "errors.returnAddressTooFar", errorParams });
  });

  test("a leg no route was measured to is refused, moved or not, whatever the owner accepts", () => {
    for (const moved of [true, false]) {
      const measured = { distanceKm: 3, moved };
      const unmeasured = { distanceKm: null, moved };
      for (const [outboundLeg, returnLeg] of [
        [unmeasured, null],
        [measured, unmeasured],
      ] as const) {
        for (const beyondRangeAccepted of [undefined, true]) {
          assert.deepEqual(
            refuseDeliveryDistances({
              outboundLeg,
              returnLeg,
              settings: IN_MILES,
              beyondRangeAccepted,
            }),
            { error: "errors.storeCoordinatesNotConfigured" },
          );
        }
      }
    }
  });

  test("a measured leg left where it was booked is held to no maximum, even once delivery is off", () => {
    const leg = { distanceKm: 50, moved: false };
    for (const settings of [IN_MILES, { ...IN_MILES, enabled: false }, undefined]) {
      assert.equal(refuseDeliveryDistances({ outboundLeg: leg, returnLeg: leg, settings }), null);
    }
  });

  test("the owner's word lets both legs past the maximum, never past a delivery turned off", () => {
    const leg = { distanceKm: 50, moved: true };
    const far = { outboundLeg: leg, returnLeg: leg, beyondRangeAccepted: true };
    assert.equal(refuseDeliveryDistances({ ...far, settings: IN_MILES }), null);
    for (const settings of [{ ...IN_MILES, enabled: false }, undefined]) {
      assert.deepEqual(refuseDeliveryDistances({ ...far, settings }), {
        error: "errors.deliveryNotEnabled",
      });
    }
  });
});
