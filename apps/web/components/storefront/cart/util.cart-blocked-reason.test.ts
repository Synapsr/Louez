import assert from "node:assert/strict";
import { test } from "node:test";

import { getCartBlockedReasonKey } from "./util.cart-blocked-reason";

test("the catalog's state comes before what the delivery modes refuse", () => {
  assert.equal(getCartBlockedReasonKey("error", false, null), "resolveError");
  assert.equal(getCartBlockedReasonKey("error", false, "delivery_unavailable"), "resolveError");
  assert.equal(getCartBlockedReasonKey("loading", false, "conflict"), "checking");
  assert.equal(getCartBlockedReasonKey("ready", true, "conflict"), "checkoutBlocked");
});

test("once read, a conflict or a delivery the store cannot make blocks the cart", () => {
  assert.equal(getCartBlockedReasonKey("ready", false, "conflict"), "deliveryConflict");
  assert.equal(
    getCartBlockedReasonKey("ready", false, "delivery_unavailable"),
    "deliveryUnavailable",
  );
  assert.equal(getCartBlockedReasonKey("ready", false, "pickup_only"), null);
  assert.equal(getCartBlockedReasonKey("ready", false, null), null);
});
