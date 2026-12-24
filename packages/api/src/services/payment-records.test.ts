import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

// @louez/types and @louez/utils are CommonJS workspace packages: their named
// exports are not statically visible to the ESM loader, so hand them over
// through require.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const {
  depositBalance,
  depositReturnAmount,
  paymentAmount,
  recordedPaymentAmount,
  refundAmount,
  refusedWhateverTheCurrency,
} = await import("./payment-amount");
const { money, moneyIn } = await import("./payment-records");

// A payment recorded and a deposit return write their amount in the
// reservation's currency (`moneyIn`), where they wrote euros (`money`): a
// euro amount, as the write accepts it, reads byte for byte as it did.
describe("the amount of a payment recorded, as its preview writes it", () => {
  test("in euros, every amount the write accepts reads as it did", () => {
    const amounts = [
      "1",
      "0.01",
      "0.5",
      "007.5",
      "80.00",
      "150",
      "999.99",
      "1000",
      "1234.5",
      "99999999.99",
      "-0.01",
      "-20.5",
      "-1234567.89",
    ];
    for (const raw of amounts) {
      const amount = paymentAmount(raw);
      assert.ok(amount, raw);
      assert.equal(moneyIn(amount, "EUR"), money(raw), raw);
    }
    // And a balance, written with two decimals by the deposit return's refusal.
    for (const balance of [0, 0.5, 30, 1234.56, -5]) {
      assert.equal(moneyIn(balance.toFixed(2), "EUR"), money(balance.toFixed(2)), String(balance));
    }
  });

  test("in another currency, with its own symbol and exactly the digits the row holds", () => {
    assert.equal(moneyIn("1.00", "JPY"), "¥1");
    assert.equal(moneyIn("1500.00", "JPY"), "¥1,500");
    assert.equal(moneyIn("80.00", "CHF"), "CHF 80.00");
    assert.equal(moneyIn("20.50", "GBP"), "£20.50");
  });
});

describe("an amount that is not text", () => {
  test("is refused by the shared parser and every verdict, never read as a number, never a throw", () => {
    const notText: unknown[] = [7, [7], ["7.123"], { amount: "7" }, null, undefined, 7.5, true];
    for (const raw of notText) {
      const label = JSON.stringify(raw) ?? String(raw);
      const value = raw as string;
      assert.equal(paymentAmount(raw), null, label);
      assert.deepEqual(
        recordedPaymentAmount(value, "rental", "EUR"),
        { ok: false, refusal: "amount_invalid" },
        label,
      );
      assert.deepEqual(
        depositReturnAmount(value, "EUR", 10_000),
        { ok: false, refusal: "amount_invalid" },
        label,
      );
      assert.deepEqual(
        refundAmount(value, "EUR", 10_000),
        { ok: false, refusal: "amount_invalid" },
        label,
      );
      assert.equal(refusedWhateverTheCurrency(value, true), true, label);
    }
  });
});

// What a deposit return may still give back: a Stripe refund of the deposit
// still pending at Stripe has already gone back, as Stripe counts it on its
// charge (the webhook nets the charge it gives back: here from 50 to 30).
describe("the deposit still returnable", () => {
  test("counts a Stripe refund pending at Stripe as returned, never a failed one", () => {
    const charge = (amount: string) => ({
      id: "pay_deposit",
      type: "deposit",
      status: "completed",
      amount,
      method: "stripe",
      currency: "EUR",
      stripeRefundId: null,
      stripePaymentIntentId: "pi_1",
      stripeCheckoutSessionId: null,
    });
    const stripeRefund = (status: string) => ({
      type: "deposit_return",
      status,
      amount: "20.00",
      method: "stripe",
      currency: "EUR",
      refundOfPaymentId: "pay_deposit",
      stripeRefundId: "re_1",
      stripePaymentIntentId: null,
      stripeCheckoutSessionId: null,
    });
    for (const status of ["completed", "pending"]) {
      assert.deepEqual(depositBalance([charge("30.00"), stripeRefund(status)], "EUR"), {
        collected: 5_000,
        returned: 2_000,
        returnable: 3_000,
      });
    }
    // A refund Stripe refused leaves the charge whole.
    assert.equal(
      depositBalance([charge("50.00"), stripeRefund("failed")], "EUR").returnable,
      5_000,
    );
    // A return recorded by hand that is not completed gives nothing back.
    const deposit = { type: "deposit", status: "completed", amount: "50.00" };
    assert.equal(
      depositBalance(
        [deposit, { type: "deposit_return", status: "pending", amount: "20.00" }],
        "EUR",
      ).returnable,
      5_000,
    );
  });
});
