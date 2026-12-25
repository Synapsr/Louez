import assert from "node:assert/strict";
import { test } from "node:test";

import { deliveryFeeActivityView } from "./util.delivery-fee-activity";

const CHANGE = { previous: 30, updated: 0, backToAutomatic: false };

test("a change of the delivery fee is read from the edit that made it", () => {
  assert.deepEqual(
    deliveryFeeActivityView("modified", { difference: -30, deliveryFee: CHANGE }),
    CHANGE,
  );
});

test("any other event, or an edit that left the fee as it was, says nothing of it", () => {
  assert.equal(deliveryFeeActivityView("modified", { difference: 10 }), null);
  assert.equal(deliveryFeeActivityView("modified", { deliveryFee: null }), null);
  assert.equal(deliveryFeeActivityView("modified", null), null);
  assert.equal(deliveryFeeActivityView("created", { deliveryFee: CHANGE }), null);
});
