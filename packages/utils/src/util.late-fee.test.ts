import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { LateFeeRule } from "@louez/types";

import {
  getLateFeeBalance,
  getLateFeesKeptFromDeposit,
  getLateFeeTotal,
  lateFeeRuleOfBooking,
} from "./util.late-fee";

const rule: LateFeeRule = { method: "daily_amount", amount: "15.00", graceMinutes: 60, cap: null };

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
});
