import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { LateFeeRule } from "@louez/types";

import {
  getKeptForDamages,
  getLateFeeBalance,
  getLateFeesKeptFromDeposit,
  getLateFeeTotal,
  getLateFeesReserved,
  lateFeeRuleOfBooking,
} from "./util.late-fee";

const rule: LateFeeRule = { method: "fixed_per_day", amount: "15.00", graceMinutes: 60, cap: null };

describe("lateFeeRuleOfBooking", () => {
  test("keeps the store's rule, none when it charges none", () => {
    assert.deepEqual(lateFeeRuleOfBooking({ lateFees: rule }, { source: "online" }), rule);
    assert.equal(lateFeeRuleOfBooking({ lateFees: null }, { source: "online" }), null);
    assert.equal(lateFeeRuleOfBooking(null, {}), null);
  });

  test("a marketplace booking keeps none, made there or on the storefront it links to", () => {
    assert.equal(lateFeeRuleOfBooking({ lateFees: rule }, { source: "marketplace" }), null);
    assert.equal(
      lateFeeRuleOfBooking({ lateFees: rule }, { source: "online", salesChannel: "marketplace" }),
      null,
    );
  });
});

describe("getLateFeeBalance", () => {
  const fee = (amount: string, cancelledAt: Date | null = null) => ({ amount, cancelledAt });
  const paid = (amount: string, extra: Record<string, unknown> = {}) => ({
    id: `payment-${amount}`,
    type: "late_fee",
    status: "completed",
    amount,
    ...extra,
  });

  test("what the standing returns charged, less what was paid for it", () => {
    assert.deepEqual(
      getLateFeeBalance(
        {
          status: "completed",
          lateFees: [fee("15.00"), fee("25.00"), fee("99.00", new Date())],
          payments: [paid("10.00"), { type: "rental", status: "completed", amount: "500" }],
        },
        "EUR",
      ),
      { applied: 40, paid: 10, due: 30 },
    );
  });

  test("a refund is owed again, and money paid beyond the fee owes nothing", () => {
    const payment = paid("30.00");
    const refund = {
      type: "rental",
      status: "completed",
      amount: "12.00",
      refundOfPaymentId: payment.id,
    };
    const reservation = { status: "completed", lateFees: [fee("30.00")] };
    assert.equal(getLateFeeBalance({ ...reservation, payments: [payment, refund] }, "EUR").due, 12);
    assert.deepEqual(
      getLateFeeBalance({ status: "ongoing", lateFees: [], payments: [payment] }, "EUR"),
      { applied: 0, paid: 30, due: 0 },
    );
  });

  test("a cancelled reservation owes nothing", () => {
    assert.equal(
      getLateFeeBalance({ status: "cancelled", lateFees: [fee("30.00")], payments: [] }, "EUR").due,
      0,
    );
  });
});

test("getLateFeeTotal leaves out the fees of the returns undone, to the cent", () => {
  assert.equal(
    getLateFeeTotal([
      { amount: "0.10", cancelledAt: null },
      { amount: "0.20", cancelledAt: null },
      { amount: "99.00", cancelledAt: "2030-06-05T09:00:00.000Z" },
    ]),
    0.3,
  );
  assert.equal(getLateFeeTotal([]), 0);
});

test("getLateFeesKeptFromDeposit counts what came off the deposit, not what was paid apart", () => {
  const kept = {
    id: "kept",
    type: "late_fee",
    status: "completed",
    amount: "30.00",
    retainedFromPaymentId: "deposit",
  };
  const apart = { id: "apart", type: "late_fee", status: "completed", amount: "15.00" };
  assert.equal(getLateFeesKeptFromDeposit([kept, apart], "EUR"), 30);
  assert.equal(getLateFeesKeptFromDeposit([apart], "EUR"), 0);
  // Refunded by hand, apart from the deposit: the deposit gives back no more for it.
  const refund = {
    id: "refund",
    type: "rental",
    status: "completed",
    amount: "30.00",
    refundOfPaymentId: "kept",
  };
  assert.equal(getLateFeesKeptFromDeposit([kept, refund], "EUR"), 30);
  assert.equal(getLateFeesKeptFromDeposit([{ ...kept, status: "refunded" }], "EUR"), 0);
});

test("what a capture under way takes is no longer due, until it lapses", () => {
  const hold = (until: number) => ({
    type: "deposit_hold",
    status: "authorized",
    amount: "300.00",
    lateFeeReserved: "20.00",
    lateFeeReservedUntil: new Date(Date.now() + until),
  });
  const owes = (payments: Array<ReturnType<typeof hold>>) =>
    getLateFeeBalance(
      { status: "completed", lateFees: [{ amount: "30.00", cancelledAt: null }], payments },
      "EUR",
    );
  assert.deepEqual(owes([hold(60_000)]), { applied: 30, paid: 0, due: 10 });
  assert.equal(getLateFeesReserved([hold(60_000)]), 20);
  assert.equal(owes([hold(-1_000)]).due, 30);
});

test("getKeptForDamages: the damages recorded, or the rest of a capture that took late fees", () => {
  const capture = (values: Record<string, unknown> = {}) => ({
    id: "capture",
    type: "deposit_capture",
    status: "completed",
    amount: "30.00",
    keptAmount: "10.00",
    ...values,
  });
  const fee = (amount: string) => ({
    id: "fee",
    type: "late_fee",
    status: "completed",
    amount,
    retainedFromPaymentId: "capture",
  });
  const damage = (amount: string) => ({
    id: "damage",
    type: "damage",
    status: "completed",
    amount,
  });
  assert.equal(getKeptForDamages([capture(), fee("20.00")], "EUR"), 10);
  // The same damages, recorded too: counted once.
  assert.equal(getKeptForDamages([capture(), fee("20.00"), damage("10.00")], "EUR"), 10);
  assert.equal(getKeptForDamages([capture(), fee("20.00"), damage("25.00")], "EUR"), 25);
  // Refunded since, in part: that part goes first.
  assert.equal(getKeptForDamages([capture({ amount: "24.00" }), fee("20.00")], "EUR"), 4);
  assert.equal(getKeptForDamages([capture({ amount: "15.00" }), fee("15.00")], "EUR"), 0);
  // A capture that says nothing of it keeps nothing by itself.
  assert.equal(getKeptForDamages([capture({ keptAmount: null })], "EUR"), 0);
});
