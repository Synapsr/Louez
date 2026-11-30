import assert from "node:assert/strict";
import { test } from "node:test";

import { previewRefundOutput } from "./stripe-refunds";

// What the refund dialog reads before a person refunds: the store's Stripe balance is
// always answered, as a figure or as null when Stripe could not tell it.

const preview = {
  paymentId: "pay_1",
  reservationId: "res_1",
  number: "2031-0042",
  type: "rental",
  paidAt: "2031-05-20T10:00:00.000Z",
  currency: "EUR",
  paid: "120.00",
  refunded: "0.00",
  inFlight: "0.00",
  refundable: "120.00",
  card: null,
  creditNote: false,
};

test("the balance, positive, empty or already negative, and who covers it once negative", () => {
  for (const stripeBalance of [
    { available: "30.00", platformAdvancesNegativeBalance: false },
    { available: "0.00", platformAdvancesNegativeBalance: false },
    { available: "-20.00", platformAdvancesNegativeBalance: true },
    { available: "4500", platformAdvancesNegativeBalance: true },
  ]) {
    assert.deepEqual(
      previewRefundOutput.parse({ ...preview, stripeBalance }).stripeBalance,
      stripeBalance,
    );
  }
});

test("a balance Stripe could not tell is null, never left out", () => {
  assert.equal(previewRefundOutput.parse({ ...preview, stripeBalance: null }).stripeBalance, null);
  assert.equal(previewRefundOutput.safeParse(preview).success, false);
  assert.equal(
    previewRefundOutput.safeParse({ ...preview, stripeBalance: { available: "30.00" } }).success,
    false,
  );
});
