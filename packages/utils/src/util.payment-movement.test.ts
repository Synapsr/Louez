import assert from "node:assert/strict";
import { test } from "node:test";

import {
  type SettledPaymentRow,
  getSettledPaymentAmount,
  isPaymentInCurrency,
  isPaymentReceipt,
  refundRowCounts,
} from "./util.payment-movement";

// A reservation booked in euros, whose store has moved to dollars since.
const row = (overrides: Partial<SettledPaymentRow> = {}): SettledPaymentRow => ({
  id: "payment",
  type: "rental",
  status: "completed",
  amount: "50.00",
  method: "stripe",
  currency: "EUR",
  stripeRefundId: null,
  stripePaymentIntentId: "pi_1",
  checkoutSessionId: null,
  ...overrides,
});

test("only a Stripe payment states a currency of its own", () => {
  assert.equal(isPaymentInCurrency(row({ currency: "USD" }), "EUR"), false);
  assert.equal(isPaymentInCurrency(row({ currency: "eur" }), "EUR"), true);
  // A Stripe row with none stored is in its reservation's.
  assert.equal(isPaymentInCurrency(row({ currency: null }), "EUR"), true);
  // So is any other payment, whatever the column holds: older manual rows kept its default.
  for (const method of ["cash", "card", "transfer", "check", "other"]) {
    assert.equal(isPaymentInCurrency(row({ method, currency: "USD" }), "EUR"), true, method);
  }
  // A row loaded without its method or its currency counts.
  assert.equal(isPaymentInCurrency({}, "EUR"), true);
  assert.equal(isPaymentInCurrency({ currency: "USD" }, "EUR"), true);
});

test("the settled amount in a currency leaves out a card payment in another", () => {
  const payments = [
    row({ id: "euros", amount: "50.00", currency: "EUR" }),
    row({ id: "dollars", amount: "70.00", currency: "USD" }),
    row({ id: "cash", amount: "20.00", method: "cash", currency: "EUR" }),
    row({ id: "deposit", type: "deposit", amount: "300.00" }),
  ];

  assert.equal(getSettledPaymentAmount(payments, "rental", "EUR"), 70);
  assert.equal(getSettledPaymentAmount(payments, "rental", "USD"), 90);
  // Without a currency, every receipt counts, as before.
  assert.equal(getSettledPaymentAmount(payments, "rental"), 140);
  assert.equal(getSettledPaymentAmount(payments, "deposit", "EUR"), 300);
});

test("a refund follows the payment it gives back, not its own method", () => {
  const charge = row({ id: "dollars", amount: "70.00", currency: "USD" });
  // Given back in cash: the row says nothing of the charge's currency.
  const refund = row({
    id: "refund",
    amount: "30.00",
    method: "cash",
    currency: "EUR",
    refundOfPaymentId: "dollars",
    stripePaymentIntentId: null,
  });

  // The dollars were never counted toward the euros owed: neither is their refund.
  assert.equal(getSettledPaymentAmount([charge, refund], "rental", "EUR"), 0);
  assert.equal(getSettledPaymentAmount([charge, refund], "rental", "USD"), 40);
  assert.equal(getSettledPaymentAmount([charge, refund], "rental"), 40);
});

test("a Stripe refund row counts for nothing, in any currency", () => {
  const charge = row({ id: "charge", amount: "70.00" });
  const stripeRefund = row({
    id: "refund",
    amount: "30.00",
    refundOfPaymentId: "charge",
    stripeRefundId: "re_1",
    stripePaymentIntentId: null,
  });

  assert.equal(getSettledPaymentAmount([charge, stripeRefund], "rental", "EUR"), 70);
  assert.equal(getSettledPaymentAmount([charge, stripeRefund], "rental"), 70);
});

test("a refund row counts once completed, or while Stripe states it pending, as Stripe counts it", () => {
  const stripeRefund = (status: string) =>
    row({ status, stripeRefundId: "re_1", stripePaymentIntentId: null, refundOfPaymentId: "p" });
  assert.equal(refundRowCounts(stripeRefund("completed")), true);
  assert.equal(refundRowCounts(stripeRefund("pending")), true);
  assert.equal(refundRowCounts(stripeRefund("failed")), false);
  // A row recorded by hand is completed or nothing: pending is no money given back.
  const byHand = (status: string) =>
    row({ status, method: "cash", stripePaymentIntentId: null, refundOfPaymentId: "p" });
  assert.equal(refundRowCounts(byHand("completed")), true);
  assert.equal(refundRowCounts(byHand("pending")), false);
});

test("a refund asked of the store's own processor counts at once, until it fails", () => {
  const deposit = row({ id: "deposit", type: "deposit", amount: "300.00", method: "online" });
  const refund = (status: string) =>
    row({
      id: "refund",
      type: "deposit_return",
      amount: "100.00",
      method: "online",
      status,
      stripePaymentIntentId: null,
      refundOfPaymentId: "deposit",
    });
  for (const [status, held] of [
    ["pending", 200],
    ["completed", 200],
    ["failed", 300],
    ["cancelled", 300],
  ] as const) {
    assert.equal(refundRowCounts(refund(status)), held === 200, status);
    assert.equal(getSettledPaymentAmount([deposit, refund(status)], "deposit", "EUR"), held);
  }
});

test("a receipt is money on its way in: no refund row, whether Stripe's or recorded by hand", () => {
  assert.equal(isPaymentReceipt(row({ status: "pending", checkoutSessionId: "cs_1" })), true);
  assert.equal(isPaymentReceipt(row({ method: "cash", stripePaymentIntentId: null })), true);
  // A Stripe refund still pending at Stripe, with or without the payment it gives back named.
  for (const refundOfPaymentId of ["p", null]) {
    assert.equal(
      isPaymentReceipt(
        row({
          status: "pending",
          stripeRefundId: "re_1",
          stripePaymentIntentId: null,
          refundOfPaymentId,
        }),
      ),
      false,
    );
  }
  assert.equal(
    isPaymentReceipt(row({ method: "cash", stripePaymentIntentId: null, refundOfPaymentId: "p" })),
    false,
  );
});
