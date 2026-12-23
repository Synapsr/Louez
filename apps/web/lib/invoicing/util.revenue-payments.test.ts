import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { amountToInvoice, type RevenuePaymentRow } from "./util.revenue-payments";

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
