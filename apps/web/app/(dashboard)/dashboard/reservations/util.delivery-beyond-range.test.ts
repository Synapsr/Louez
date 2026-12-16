import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { acceptsDeliveryDistance, resolveDeliveryFee } from "./util.delivery-beyond-range";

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
