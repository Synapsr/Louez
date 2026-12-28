import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { amountToInvoice, refundCredits, type RevenuePaymentRow } from "./util.revenue-payments";

const row = (values: Partial<RevenuePaymentRow>): RevenuePaymentRow => ({
  id: "payment",
  type: "rental",
  status: "completed",
  amount: "100.00",
  stripeRefundId: null,
  refundOfPaymentId: null,
  retainedFromPaymentId: null,
  ...values,
});

const NONE = new Map<string, number>();

describe("amountToInvoice", () => {
  test("a payment received is invoiced for its amount, once", () => {
    for (const type of ["rental", "damage", "adjustment", "deposit_capture", "late_fee"]) {
      const payment = row({ type });
      assert.equal(amountToInvoice(payment, [payment], NONE), 10_000, type);
      assert.equal(amountToInvoice(payment, [payment], new Map([["payment", 10_000]])), 0, type);
    }
  });

  test("a deposit, a refund, a payment not received or paid back has nothing to bill", () => {
    for (const values of [
      { type: "deposit" },
      { type: "deposit_hold" },
      { status: "pending" },
      { refundOfPaymentId: "other" },
      { stripeRefundId: "re_1" },
      { type: "adjustment", amount: "-20.00" },
    ]) {
      const payment = row(values);
      assert.equal(amountToInvoice(payment, [payment], NONE), 0, JSON.stringify(values));
    }
  });

  test("a capture is invoiced without the late fee kept from it, which has its own invoice", () => {
    const capture = row({ id: "capture", type: "deposit_capture" });
    const fee = row({
      id: "fee",
      type: "late_fee",
      amount: "45.00",
      retainedFromPaymentId: "capture",
    });
    const rows = [capture, fee];
    assert.equal(amountToInvoice(capture, rows, NONE), 5_500);
    assert.equal(amountToInvoice(fee, rows, NONE), 4_500);
    // Whichever is invoiced first.
    assert.equal(amountToInvoice(fee, rows, new Map([["capture", 5_500]])), 4_500);
    assert.equal(amountToInvoice(capture, rows, new Map([["fee", 4_500]])), 5_500);
  });

  test("a capture kept whole for a late fee has nothing left to bill", () => {
    const capture = row({ id: "capture", type: "deposit_capture", amount: "45.00" });
    const fee = row({
      id: "fee",
      type: "late_fee",
      amount: "45.00",
      retainedFromPaymentId: "capture",
    });
    assert.equal(amountToInvoice(capture, [capture, fee], NONE), 0);
  });

  test("a late fee kept from a capture already invoiced whole is not billed again", () => {
    const capture = row({ id: "capture", type: "deposit_capture" });
    const fee = row({
      id: "fee",
      type: "late_fee",
      amount: "45.00",
      retainedFromPaymentId: "capture",
    });
    assert.equal(amountToInvoice(fee, [capture, fee], new Map([["capture", 10_000]])), 0);
  });

  test("a late fee kept from a deposit received by hand is billed whole", () => {
    const deposit = row({ id: "deposit", type: "deposit" });
    const fee = row({ type: "late_fee", amount: "45.00", retainedFromPaymentId: "deposit" });
    assert.equal(amountToInvoice(fee, [deposit, fee], NONE), 4_500);
  });
});

describe("the credits of a refund late fees are kept from", () => {
  // 30.00 captured: 10.00 billed on the capture's invoice, 12.00 and 8.00 on two late fees'.
  const credits = (refund: number, refunded: number, credited: [number, number, number]) =>
    refundCredits({
      refund,
      refunded,
      payment: { paymentId: "capture", gross: 3000, invoiced: 1000, credited: credited[0] },
      lateFees: [
        { paymentId: "first", gross: 1200, invoiced: 1200, credited: credited[1] },
        { paymentId: "last", gross: 800, invoiced: 800, credited: credited[2] },
      ],
    }).map((credit) => [credit.paymentId, credit.amount]);

  test("the capture's own part first, then the last late fee kept", () => {
    assert.deepEqual(credits(400, 400, [0, 0, 0]), [["capture", 400]]);
    assert.deepEqual(credits(1500, 1900, [400, 0, 0]), [
      ["capture", 600],
      ["last", 800],
      ["first", 100],
    ]);
    assert.deepEqual(credits(1100, 3000, [1000, 100, 800]), [["first", 1100]]);
  });

  test("a late fee without an invoice credits nothing, and never the capture's in its place", () => {
    const input = {
      refund: 1500,
      refunded: 1500,
      payment: { paymentId: "capture", gross: 3000, invoiced: 1000, credited: 0 },
      lateFees: [{ paymentId: "fee", gross: 2000, invoiced: 0, credited: 0 }],
    };
    assert.deepEqual(refundCredits(input), [{ paymentId: "capture", amount: 1000 }]);
  });

  test("a capture invoiced whole before the late fee was kept credits that fee too", () => {
    const input = {
      refund: 1500,
      refunded: 1500,
      payment: { paymentId: "capture", gross: 3000, invoiced: 3000, credited: 0 },
      lateFees: [{ paymentId: "fee", gross: 2000, invoiced: 0, credited: 0 }],
    };
    assert.deepEqual(refundCredits(input), [{ paymentId: "capture", amount: 1500 }]);
  });

  test("a deposit has no invoice: only its late fees are credited", () => {
    const input = {
      refund: 17000,
      refunded: 17000,
      payment: { paymentId: "deposit", gross: 20000, invoiced: 0, credited: 0 },
      lateFees: [{ paymentId: "fee", gross: 4500, invoiced: 4500, credited: 0 }],
    };
    assert.deepEqual(refundCredits(input), [{ paymentId: "fee", amount: 1500 }]);
  });
});
