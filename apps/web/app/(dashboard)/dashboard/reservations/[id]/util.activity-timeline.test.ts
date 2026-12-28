import assert from "node:assert/strict";
import test from "node:test";

import {
  getActivityIconTone,
  getPaymentActivityDisplay,
  lateFeeActivityView,
  withoutRepeatedPayments,
} from "./util.activity-timeline";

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
  assert.deepEqual(
    [manual.title, manual.sign, manual.tone, manual.amount],
    ["refund", "-", "out", 119.78],
  );
  const stripe = getPaymentActivityDisplay("payment_updated", { refundAmount: 50 });
  assert.deepEqual([stripe.title, stripe.amount], ["refund", 50]);
});

test("money recorded carries its type and a plus", () => {
  const display = getPaymentActivityDisplay("payment_added", { type: "deposit", amount: "950" });
  assert.deepEqual(
    [display.paymentType, display.sign, display.tone, display.amount],
    ["deposit", "+", "in", 950],
  );
  const lateFee = getPaymentActivityDisplay("payment_added", { type: "late_fee", amount: 45 });
  assert.deepEqual([lateFee.paymentType, lateFee.sign, lateFee.tone], ["lateFee", "+", "in"]);
  const adjustment = getPaymentActivityDisplay("payment_added", {
    type: "adjustment",
    amount: -12,
  });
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

test("a late fee's line says how late the return was, and why it was cancelled", () => {
  assert.deepEqual(
    lateFeeActivityView("late_fee_applied", { amount: "45.00", lateMinutes: 1620 }),
    {
      lateMinutes: 1620,
      reason: null,
    },
  );
  assert.deepEqual(lateFeeActivityView("late_fee_waived", { reason: "goodwill" }), {
    lateMinutes: null,
    reason: "goodwill",
  });
  assert.equal(lateFeeActivityView("payment_added", { reason: "goodwill" }), null);
});

test("one online payment reported twice is told once, the Stripe report kept", () => {
  const at = new Date("2026-12-02T10:00:00Z");
  const kept = withoutRepeatedPayments([
    { activityType: "payment_received", metadata: { amount: 28.35 }, createdAt: at },
    { activityType: "created", metadata: null, createdAt: at },
    {
      activityType: "payment_received",
      metadata: { amount: 28.35, method: "stripe" },
      createdAt: new Date(at.getTime() + 30_000),
    },
    {
      activityType: "payment_received",
      metadata: { amount: 28.35, method: "stripe" },
      createdAt: new Date(at.getTime() + 3 * 86_400_000),
    },
  ]);
  assert.equal(kept.length, 3);
  assert.equal(kept[0].metadata?.method, "stripe");
  assert.equal(kept[1].activityType, "created");
});

test("two online payments of the same amount, each with its own intent, are both told", () => {
  const at = new Date("2026-12-02T10:00:00Z");
  const kept = withoutRepeatedPayments([
    {
      activityType: "payment_received",
      metadata: { amount: 50, method: "stripe", paymentIntentId: "pi_1" },
      createdAt: at,
    },
    {
      activityType: "payment_received",
      metadata: { amount: 50, method: "stripe", paymentIntentId: "pi_2" },
      createdAt: new Date(at.getTime() + 30_000),
    },
    // The same intent reported again: told once.
    {
      activityType: "payment_received",
      metadata: { amount: 50, method: "stripe", paymentIntentId: "pi_2" },
      createdAt: new Date(at.getTime() + 60_000),
    },
  ]);
  assert.equal(kept.length, 2);
  assert.deepEqual(
    kept.map((activity) => activity.metadata?.paymentIntentId),
    ["pi_1", "pi_2"],
  );
});

test("an event's icon is tinted by what it means", () => {
  assert.equal(getActivityIconTone("confirmed", null), "success");
  assert.equal(getActivityIconTone("payment_received", { amount: 50 }), "success");
  assert.equal(getActivityIconTone("payment_added", { type: "rental", amount: 50 }), "success");
  assert.equal(getActivityIconTone("deposit_failed", null), "destructive");
  assert.equal(getActivityIconTone("deposit_captured", { amount: 300 }), "destructive");
  assert.equal(getActivityIconTone("deposit_authorized", { amount: 300 }), "warning");
  assert.equal(getActivityIconTone("modified", null), "warning");
  assert.equal(getActivityIconTone("partial_return", null), "info");
  assert.equal(getActivityIconTone("returned", null), "info");
  assert.equal(getActivityIconTone("created", null), "muted");
  assert.equal(getActivityIconTone("note_updated", { templateId: "contract" }), "muted");
});

test("damages are red; money given back, a deleted payment, a payment link and a refund stay muted", () => {
  assert.equal(getActivityIconTone("payment_added", { type: "damage", amount: 80 }), "destructive");
  assert.equal(
    getActivityIconTone("payment_added", { type: "deposit_return", amount: 300 }),
    "muted",
  );
  assert.equal(getActivityIconTone("payment_added", { type: "adjustment", amount: -20 }), "muted");
  assert.equal(
    getActivityIconTone("payment_added", { isPaymentRequest: true, amount: 20 }),
    "muted",
  );
  assert.equal(getActivityIconTone("payment_updated", { action: "deleted" }), "muted");
  assert.equal(getActivityIconTone("payment_updated", { action: "refunded", amount: 10 }), "muted");
  assert.equal(getActivityIconTone("payment_updated", null), "warning");
  assert.equal(getActivityIconTone("payment_updated", null, { isRefund: true }), "muted");
});
