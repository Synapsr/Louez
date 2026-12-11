import assert from "node:assert/strict";
import { test } from "node:test";

import { previewRefundOutput } from "./stripe-refunds";

// What the refund dialog reads before a person refunds: the store's Stripe account and
// balance are always answered: the balance as a figure, or null when Stripe did not tell it;
// the whole as null when Stripe did not tell which account it is.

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
    { available: "30.00", platformAdvancesNegativeBalance: false, withheld: false },
    { available: "0.00", platformAdvancesNegativeBalance: false, withheld: false },
    { available: "-20.00", platformAdvancesNegativeBalance: true, withheld: false },
    { available: "4500", platformAdvancesNegativeBalance: true, withheld: false },
  ]) {
    assert.deepEqual(
      previewRefundOutput.parse({ ...preview, stripeBalance }).stripeBalance,
      stripeBalance,
    );
  }
});

test("a balance Stripe did not tell, or withheld, is null, beside the account it did tell", () => {
  for (const platformAdvancesNegativeBalance of [true, false]) {
    for (const withheld of [false, true]) {
      const stripeBalance = { available: null, platformAdvancesNegativeBalance, withheld };
      assert.deepEqual(
        previewRefundOutput.parse({ ...preview, stripeBalance }).stripeBalance,
        stripeBalance,
      );
    }
  }
});

test("an account Stripe did not tell is null, never left out", () => {
  assert.equal(previewRefundOutput.parse({ ...preview, stripeBalance: null }).stripeBalance, null);
  assert.equal(previewRefundOutput.safeParse(preview).success, false);
  assert.equal(
    previewRefundOutput.safeParse({ ...preview, stripeBalance: { available: "30.00" } }).success,
    false,
  );
  assert.equal(
    previewRefundOutput.safeParse({
      ...preview,
      stripeBalance: { platformAdvancesNegativeBalance: true },
    }).success,
    false,
  );
  assert.equal(
    previewRefundOutput.safeParse({
      ...preview,
      stripeBalance: { available: "30.00", platformAdvancesNegativeBalance: true },
    }).success,
    false,
    "whether it is withheld is always said",
  );
});
