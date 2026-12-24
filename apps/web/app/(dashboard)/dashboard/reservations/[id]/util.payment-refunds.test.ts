import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getRemainingRefundableAmount,
  isManualPaymentRefundEligible,
  paymentDeletionBlock,
  type PaymentRefundState,
} from "./util.payment-refunds";

const row = (overrides: Partial<PaymentRefundState> & { id: string }): PaymentRefundState => ({
  amount: "100.00",
  type: "rental",
  method: "cash",
  status: "completed",
  refundOfPaymentId: null,
  stripeRefundId: null,
  stripePaymentIntentId: null,
  stripeCheckoutSessionId: null,
  ...overrides,
});

test("manual refunds come off what is left to give back", () => {
  const original = row({ id: "cash" });
  const payments = [
    original,
    row({ id: "r1", amount: "30.00", refundOfPaymentId: "cash" }),
    row({ id: "r2", amount: "20.00", refundOfPaymentId: "cash" }),
    row({ id: "r3", amount: "10.00", refundOfPaymentId: "cash", status: "pending" }),
  ];

  assert.equal(getRemainingRefundableAmount(original, payments), 50);
  assert.equal(isManualPaymentRefundEligible(original, payments), true);
});

test("a Stripe refund linked to its charge is not taken off a second time", () => {
  // 100 charged, 30 refunded: the webhook left the charge at 70.
  const charge = row({
    id: "charge",
    amount: "70.00",
    method: "stripe",
    stripePaymentIntentId: "pi_1",
  });
  const payments = [
    charge,
    row({
      id: "refund",
      amount: "30.00",
      method: "stripe",
      stripeRefundId: "re_1",
      refundOfPaymentId: "charge",
    }),
  ];

  assert.equal(getRemainingRefundableAmount(charge, payments), 70);
});

test("a late fee kept from the deposit is deleted until it is invoiced, then refunded", () => {
  const paid = row({ id: "late", type: "late_fee", amount: "45.00" });
  assert.equal(isManualPaymentRefundEligible(paid, [paid]), true);
  const kept = { ...paid, retainedFromPaymentId: "deposit" };
  assert.equal(isManualPaymentRefundEligible(kept, [kept]), false);
  assert.equal(paymentDeletionBlock(kept), null);
  const invoiced = { ...kept, invoiced: true };
  assert.equal(isManualPaymentRefundEligible(invoiced, [invoiced]), true);
  assert.equal(paymentDeletionBlock(invoiced), "invoiced");
});

test("a refund with its credit note is not deleted either", () => {
  const refund = row({ id: "refund", refundOfPaymentId: "cash" });
  assert.equal(paymentDeletionBlock(refund), null);
  assert.equal(paymentDeletionBlock({ ...refund, invoiced: true }), "credited");
});
