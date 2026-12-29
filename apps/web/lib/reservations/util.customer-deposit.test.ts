import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canAuthorizeDepositOnline,
  depositHoldBestFrom,
  depositStateKey,
  getCustomerDepositView,
  getDepositCollecting,
  type DepositPaymentLike,
} from "./util.customer-deposit";

const now = new Date("2026-09-11T10:00:00Z");
const day = (offset: number) => new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);

const payment = (overrides: Partial<DepositPaymentLike>): DepositPaymentLike => ({
  type: "deposit",
  status: "completed",
  method: "cash",
  amount: "100",
  notes: null,
  paidAt: now,
  createdAt: now,
  ...overrides,
});

const view = (
  depositStatus: string | null,
  payments: DepositPaymentLike[] = [],
  expiresAt: Date | null = null,
) =>
  getCustomerDepositView({
    depositAmount: "100",
    depositStatus,
    depositAuthorizationExpiresAt: expiresAt,
    payments,
    now,
  });

test("no deposit and no manual deposit reads as not required", () => {
  assert.deepEqual(
    getCustomerDepositView({
      depositAmount: "0",
      depositStatus: "none",
      depositAuthorizationExpiresAt: null,
      payments: [],
      now,
    }),
    { kind: "not_required" },
  );
});

test("card states map to their customer reading", () => {
  assert.equal(view("pending").kind, "to_provide");
  assert.equal(view(null).kind, "to_provide");
  assert.equal(view("card_saved").kind, "card_saved");
  assert.equal(view("failed").kind, "failed");
  assert.equal(view("released").kind, "released");
});

test("a live hold carries its expiry, an expired one reads as expired", () => {
  assert.deepEqual(view("authorized", [], day(3)), {
    kind: "held",
    amount: 100,
    expiresAt: day(3),
    imprint: false,
  });
  assert.equal(view("authorized", [], day(-1)).kind, "hold_expired");
});

test("a capture shows the amount taken, the rest released and the reason", () => {
  const captured = view("captured", [
    payment({ type: "deposit_hold", status: "completed", method: "stripe" }),
    payment({
      type: "deposit_capture",
      method: "stripe",
      amount: "40",
      notes: "Rayure sur le cadre",
      paidAt: day(-2),
    }),
  ]);
  assert.deepEqual(captured, {
    kind: "captured",
    amount: 100,
    capturedAmount: 40,
    releasedAmount: 60,
    reason: "Rayure sur le cadre",
    capturedAt: day(-2),
    collecting: false,
  });
});

test("a capture without its payment row assumes the full deposit", () => {
  const captured = view("captured");
  assert.equal(captured.kind, "captured");
  if (captured.kind === "captured") {
    assert.equal(captured.capturedAmount, 100);
    assert.equal(captured.releasedAmount, 0);
    assert.equal(captured.reason, null);
  }
});

test("a manual deposit wins over an unresolved card state", () => {
  const collected = view("pending", [payment({ method: "check", paidAt: day(-1) })]);
  assert.deepEqual(collected, {
    kind: "collected",
    amount: 100,
    method: "check",
    receivedAt: day(-1),
  });
});

test("a manual deposit given back reads as returned, partially when short", () => {
  const returned = view("pending", [
    payment({ paidAt: day(-5) }),
    payment({ type: "deposit_return", amount: "60", method: "transfer", paidAt: day(-1) }),
  ]);
  assert.deepEqual(returned, {
    kind: "returned",
    amount: 100,
    returnedAmount: 60,
    method: "transfer",
    returnedAt: day(-1),
    partial: true,
  });
});

test("a pending deposit payment does not count as collected", () => {
  assert.equal(view("pending", [payment({ status: "pending" })]).kind, "to_provide");
});

test("a held card is best asked for so that it lasts to the return, else from the pickup", () => {
  const from = (start: number, end: number) =>
    depositHoldBestFrom({ startDate: day(start), endDate: day(end), now });
  assert.deepEqual(from(12, 14), day(7));
  assert.equal(from(3, 6), null);
  // Longer than a hold: from the pickup, never after.
  assert.deepEqual(from(12, 30), day(12));
  assert.equal(from(-1, 30), null);
});

test("online authorisation opens seven days before pickup on confirmed rentals", () => {
  const base = {
    view: view("pending"),
    status: "confirmed",
    way: "hold" as const,
    now,
  };
  assert.equal(canAuthorizeDepositOnline({ ...base, startDate: day(6) }), true);
  assert.equal(canAuthorizeDepositOnline({ ...base, startDate: day(8) }), false);
  assert.equal(canAuthorizeDepositOnline({ ...base, startDate: day(-1), status: "ongoing" }), true);
  assert.equal(canAuthorizeDepositOnline({ ...base, startDate: day(1), status: "pending" }), false);
  assert.equal(canAuthorizeDepositOnline({ ...base, startDate: day(1), way: null }), false);
  assert.equal(
    canAuthorizeDepositOnline({ ...base, startDate: day(1), view: view("authorized", [], day(3)) }),
    false,
  );
  assert.equal(
    canAuthorizeDepositOnline({ ...base, startDate: day(1), view: view("failed") }),
    true,
  );
  // A card that only answers for the deposit blocks nothing: as early as they wish.
  assert.equal(canAuthorizeDepositOnline({ ...base, way: "imprint", startDate: day(90) }), true);
  assert.equal(canAuthorizeDepositOnline({ ...base, way: "pay", startDate: day(90) }), false);
});

test("a card that answers for the deposit is never said to hold it", () => {
  const hold = payment({ type: "deposit_hold", status: "authorized", processor: "swikly" });
  const held = view("authorized", [hold], day(30));
  assert.deepEqual(held, { kind: "held", amount: 100, expiresAt: day(30), imprint: true });
  assert.equal(depositStateKey({ kind: "held", imprint: true }), "imprint");
  assert.equal(depositStateKey({ kind: "released", imprint: true }), "imprint_released");
  const released = view("released", [{ ...hold, status: "cancelled" }]);
  assert.deepEqual(released, { kind: "released", amount: 100, imprint: true });
  const onMollie = view("authorized", [{ ...hold, processor: "mollie" }], day(3));
  assert.equal(onMollie.kind === "held" && onMollie.imprint, false);
});

test("what is kept of it is being charged until the processor says what it got", () => {
  const capture = payment({
    type: "deposit_capture",
    status: "pending",
    amount: "40",
    paidAt: null,
  });
  const collecting = view("captured", [capture]);
  assert.equal(collecting.kind === "captured" && collecting.collecting, true);
  assert.equal(collecting.kind === "captured" && collecting.capturedAmount, 40);
  assert.equal(depositStateKey({ kind: "captured", collecting: true }), "collecting");
  // The store reads what is being charged, not the whole deposit.
  assert.equal(getDepositCollecting([capture]), 40);
  assert.equal(getDepositCollecting([{ ...capture, status: "completed" }]), null);
  const done = view("captured", [{ ...capture, status: "completed", amount: "25" }]);
  assert.equal(done.kind === "captured" && done.collecting, false);
  assert.equal(done.kind === "captured" && done.capturedAmount, 25);
});
