import assert from "node:assert/strict";
import test from "node:test";

import { getPaymentActivityDisplay, isHiddenActivity } from "./util.activity-timeline";

test("a deposit return reads as money given back, with a minus", () => {
  const display = getPaymentActivityDisplay("payment_added", {
    type: "deposit_return",
    amount: 870,
    method: "cash",
  });
  assert.equal(display.title, "depositReturn");
  assert.equal(display.sign, "-");
  assert.equal(display.tone, "out");
  assert.equal(display.amount, 870);
});

test("a refund recorded by hand or reported by Stripe reads as a refund, with a minus", () => {
  const manual = getPaymentActivityDisplay("payment_updated", {
    action: "refunded",
    amount: 119.78,
  });
  assert.deepEqual([manual.title, manual.sign, manual.tone, manual.amount], [
    "refund",
    "-",
    "out",
    119.78,
  ]);
  const stripe = getPaymentActivityDisplay("payment_updated", { refundAmount: 50 });
  assert.deepEqual([stripe.title, stripe.amount], ["refund", 50]);
});

test("money recorded carries its type and a plus", () => {
  const display = getPaymentActivityDisplay("payment_added", { type: "deposit", amount: "950" });
  assert.deepEqual([display.paymentType, display.sign, display.tone, display.amount], [
    "deposit",
    "+",
    "in",
    950,
  ]);
  const adjustment = getPaymentActivityDisplay("payment_added", { type: "adjustment", amount: -12 });
  assert.deepEqual([adjustment.sign, adjustment.tone], ["", "out"]);
});

test("a payment request and a deleted payment never read as money in", () => {
  const request = getPaymentActivityDisplay("payment_added", {
    type: "rental",
    amount: 100,
    isPaymentRequest: true,
  });
  assert.deepEqual([request.sign, request.tone], ["", "request"]);
  const deleted = getPaymentActivityDisplay("payment_updated", { action: "deleted", amount: "20" });
  assert.deepEqual([deleted.title, deleted.sign, deleted.tone], ["deleted", "", "neutral"]);
});

test("only the automatic contract validation is left out of the history", () => {
  assert.equal(isHiddenActivity("modified", { kind: "automatic_contract_validation" }), true);
  assert.equal(isHiddenActivity("modified", { difference: 12 }), false);
  assert.equal(isHiddenActivity("created", { kind: "automatic_contract_validation" }), false);
});
