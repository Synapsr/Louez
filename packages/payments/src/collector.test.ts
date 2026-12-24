import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canTakeOnlinePayments,
  collectableMinor,
  isDepositHeld,
  onlineDepositOf,
  paymentCollectorOf,
  usesStripeConnect,
} from "./collector";

const connect = { stripeAccountId: "acct_1", stripeChargesEnabled: true };

test("Stripe Connect opens the payments of a store that chose nothing else", () => {
  const store = { ...connect, paymentProcessor: null };
  assert.deepEqual(paymentCollectorOf(store), { kind: "stripe_connect", accountId: "acct_1" });
  assert.ok(usesStripeConnect(store));
  assert.ok(!canTakeOnlinePayments({ ...store, stripeChargesEnabled: false }));
  assert.ok(!canTakeOnlinePayments({ paymentProcessor: null }));
});

test("the processor a store chose takes over, Stripe connected or not", () => {
  const store = { ...connect, paymentProcessor: "mollie", settings: { currency: "eur" } };
  assert.deepEqual(paymentCollectorOf(store), { kind: "processor", processor: "mollie" });
  assert.ok(!usesStripeConnect(store));
  assert.ok(canTakeOnlinePayments({ paymentProcessor: "mollie" }));
});

test("a currency the processor does not charge, or a processor since removed, takes nothing", () => {
  const store = { ...connect, paymentProcessor: "razorpay", settings: { currency: "EUR" } };
  assert.equal(paymentCollectorOf(store), null);
  assert.equal(paymentCollectorOf({ ...connect, paymentProcessor: "gone" }), null);
});

test("a deposit is left as what opens the store's payments can take one", () => {
  const on = (paymentProcessor: string | null, currency = "EUR") =>
    onlineDepositOf({ ...connect, paymentProcessor, settings: { currency } });
  assert.equal(on(null), "saved_card");
  assert.equal(on("mollie"), "hold");
  assert.equal(on("sumup"), "refund");
  assert.equal(on("konnect", "TND"), "by_hand");
  assert.equal(on("konnect", "GBP"), null);
  assert.equal(onlineDepositOf({ paymentProcessor: null }), null);
  assert.deepEqual(
    (["saved_card", "hold", "refund", "by_hand", null] as const).filter(isDepositHeld),
    ["saved_card", "hold"],
  );
});

test("a processor that takes no cents is asked for less, never for more", () => {
  const paypal = { kind: "processor", processor: "paypal" } as const;
  assert.equal(collectableMinor(paypal, 125_099, "HUF"), 125_000);
  assert.equal(collectableMinor(paypal, 125_099, "EUR"), 125_099);
  assert.equal(
    collectableMinor({ kind: "stripe_connect", accountId: "acct_1" }, 125_099, "HUF"),
    125_099,
  );
});
