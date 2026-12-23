import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canTakeOnlinePayments,
  collectableMinor,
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

test("a processor that takes no cents is asked for less, never for more", () => {
  const paypal = { kind: "processor", processor: "paypal" } as const;
  assert.equal(collectableMinor(paypal, 125_099, "HUF"), 125_000);
  assert.equal(collectableMinor(paypal, 125_099, "EUR"), 125_099);
  assert.equal(
    collectableMinor({ kind: "stripe_connect", accountId: "acct_1" }, 125_099, "HUF"),
    125_099,
  );
});
