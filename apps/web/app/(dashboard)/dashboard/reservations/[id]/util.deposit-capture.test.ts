import assert from "node:assert/strict";
import { test } from "node:test";

import { captureAmounts } from "./util.deposit-capture";

const capture = (amount: string, lateFee = "", currency = "EUR") =>
  captureAmounts({ amount, lateFee, currency });

test("one capture takes the late fees and the rest, summed exactly", () => {
  assert.deepEqual(capture("0,10", "0,20"), {
    ok: true,
    amount: "0.30",
    lateFeeAmount: "0.20",
    needsReason: true,
  });
});

test("the late fees alone need no reason", () => {
  for (const empty of ["", "0", "0,00"]) {
    assert.deepEqual(capture(empty, "45,00"), {
      ok: true,
      amount: "45.00",
      lateFeeAmount: "45.00",
      needsReason: false,
    });
  }
});

test("without late fees, a capture is what it was", () => {
  assert.deepEqual(capture("120"), {
    ok: true,
    amount: "120.00",
    lateFeeAmount: null,
    needsReason: true,
  });
});

test("nothing typed, a wrong amount or one its currency cannot hold is refused", () => {
  assert.deepEqual(capture("", ""), { ok: false, refusal: "amount_invalid" });
  assert.deepEqual(capture("abc", "45"), { ok: false, refusal: "amount_invalid" });
  assert.deepEqual(capture("19,999"), { ok: false, refusal: "too_precise" });
  assert.deepEqual(capture("100", "10.5", "JPY"), { ok: false, refusal: "too_precise" });
});
