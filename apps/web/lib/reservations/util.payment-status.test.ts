import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { getSettledPaymentAmount } from "@louez/utils";

import {
  getCustomerPaymentRows,
  getDamageFees,
  getDepositStillToReturn,
  getDepositTotals,
  getRentalPaid,
  getReservationMoneyBadge,
  getReservationPaymentStatus,
  hasRentalPaymentInProgress,
  isFailedRefundRow,
  isRefundRow,
  isRentalPaid,
  isStripeRefundRow,
} from "./util.payment-status";

/** A Stripe refund as the webhook records it: its own positive row carrying only the refund id. */
const stripeRefund = (amount: string, type = "rental") => ({
  type,
  status: "completed",
  amount,
  stripeRefundId: "re_1",
  stripePaymentIntentId: null,
  stripeCheckoutSessionId: null,
});

describe("isRentalPaid", () => {
  test("only a completed rental payment counts", () => {
    assert.equal(isRentalPaid([{ type: "rental", status: "completed", amount: "10" }]), true);
    assert.equal(isRentalPaid([{ type: "deposit", status: "completed", amount: "10" }]), false);
    assert.equal(isRentalPaid([{ type: "rental", status: "pending", amount: "10" }]), false);
    assert.equal(isRentalPaid([]), false);
  });

  test("a refund row never makes a rental paid", () => {
    // Fully refunded through Stripe: the charge is `refunded`, only the refund row is completed.
    assert.equal(
      isRentalPaid([
        { type: "rental", status: "refunded", amount: "0", stripePaymentIntentId: "pi_1" },
        stripeRefund("100"),
      ]),
      false,
    );
    assert.equal(
      isRentalPaid([{ type: "rental", status: "completed", amount: "10", refundOfPaymentId: "a" }]),
      false,
    );
  });

  test("with the reservation's currency, a card payment in another currency pays nothing", () => {
    const paid = (method: string, currency: string | null) => [
      { type: "rental", status: "completed", amount: "10", method, currency },
    ];

    assert.equal(isRentalPaid(paid("stripe", "USD"), "EUR"), false);
    assert.equal(getRentalPaid(paid("stripe", "USD"), "EUR"), 0);
    assert.equal(isRentalPaid(paid("stripe", "eur"), "EUR"), true);
    // A Stripe payment with no stored currency, and any payment outside Stripe, are in
    // the reservation's currency: older manual rows kept the column's EUR default.
    assert.equal(isRentalPaid(paid("stripe", null), "USD"), true);
    assert.equal(isRentalPaid(paid("cash", "EUR"), "USD"), true);
    assert.equal(getRentalPaid(paid("cash", "EUR"), "USD"), 10);
    // Without a currency, or with rows loaded without theirs, nothing is left out.
    assert.equal(isRentalPaid(paid("stripe", "USD")), true);
    assert.equal(
      isRentalPaid([{ type: "rental", status: "completed", amount: "10" }], "EUR"),
      true,
    );
  });
});

describe("isStripeRefundRow", () => {
  test("needs the refund id and no id of the charge", () => {
    assert.equal(isStripeRefundRow(stripeRefund("30")), true);
    // Older webhooks stamped the refund id on the netted charge itself.
    assert.equal(
      isStripeRefundRow({
        ...stripeRefund("70"),
        stripePaymentIntentId: "pi_1",
      }),
      false,
    );
    assert.equal(
      isStripeRefundRow({ ...stripeRefund("70"), stripeCheckoutSessionId: "cs_1" }),
      false,
    );
    assert.equal(isStripeRefundRow({}), false);
  });

  test("stays off when the charge ids were not loaded, so a receipt is never dropped by mistake", () => {
    assert.equal(isStripeRefundRow({ stripeRefundId: "re_1" }), false);
  });
});

describe("getReservationPaymentStatus", () => {
  test("paid beats processing beats unpaid", () => {
    assert.equal(
      getReservationPaymentStatus([
        { type: "rental", status: "pending", amount: "10" },
        { type: "rental", status: "completed", amount: "10" },
      ]),
      "paid",
    );
    assert.equal(
      getReservationPaymentStatus([{ type: "rental", status: "pending", amount: "10" }]),
      "processing",
    );
    assert.equal(
      getReservationPaymentStatus([{ type: "rental", status: "failed", amount: "10" }]),
      "unpaid",
    );
    assert.equal(
      hasRentalPaymentInProgress([{ type: "deposit", status: "pending", amount: "1" }]),
      false,
    );
  });
});

describe("getRentalPaid", () => {
  test("counts completed rental money only, refunds of it subtracted", () => {
    assert.equal(
      getRentalPaid(
        [
          { id: "a", type: "rental", status: "completed", amount: "100.50" },
          { id: "b", type: "deposit", status: "completed", amount: 200 },
          { id: "c", type: "deposit_return", status: "completed", amount: "200" },
          { id: "d", type: "rental", status: "pending", amount: "999" },
          { id: "e", type: "rental", status: "completed", amount: "abc" },
          { id: "f", type: "rental", status: "completed", amount: "20", refundOfPaymentId: "a" },
          { id: "g", type: "damage", status: "completed", amount: "30" },
          {
            id: "h",
            type: "deposit_return",
            status: "completed",
            amount: "5",
            refundOfPaymentId: "x",
          },
        ],
        "EUR",
      ),
      80.5,
    );
  });

  test("a Stripe refund row is neither added nor subtracted: its charge is already net", () => {
    assert.equal(
      getRentalPaid(
        [
          {
            id: "a",
            type: "rental",
            status: "completed",
            amount: "70",
            stripePaymentIntentId: "pi_1",
          },
          { id: "b", ...stripeRefund("30") },
        ],
        "EUR",
      ),
      70,
    );
    // Same once the refund row also points at its charge.
    assert.equal(
      getRentalPaid(
        [
          {
            id: "a",
            type: "rental",
            status: "completed",
            amount: "70",
            stripePaymentIntentId: "pi_1",
          },
          { id: "b", ...stripeRefund("30"), refundOfPaymentId: "a" },
        ],
        "EUR",
      ),
      70,
    );
  });
});

describe("getDepositTotals", () => {
  test("a return linked to a deposit that failed gives back nothing held, as the cancellation preview reads it", () => {
    const payments = [
      { id: "held", type: "deposit", status: "completed", amount: "60.00" },
      { id: "failed", type: "deposit", status: "failed", amount: "40.00" },
      {
        id: "return",
        type: "deposit_return",
        status: "completed",
        amount: "20.00",
        refundOfPaymentId: "failed",
      },
    ];

    assert.deepEqual(getDepositTotals(payments), { collected: 60, returned: 0, held: 60 });
    // The cancellation preview's reading of the same rows.
    assert.equal(
      getSettledPaymentAmount(payments, "deposit") -
        getSettledPaymentAmount(payments, "deposit_return"),
      60,
    );
  });

  test("a Stripe refund of a deposit is returned money, and its deposit already reads net", () => {
    const refund = (amount: string) => ({
      ...stripeRefund(amount, "deposit_return"),
      refundOfPaymentId: "card",
    });
    // 100 taken by card, 30 refunded: the webhook brought the deposit down to 70.
    assert.deepEqual(
      getDepositTotals([
        {
          id: "card",
          type: "deposit",
          status: "completed",
          amount: "70.00",
          stripePaymentIntentId: "pi_1",
        },
        refund("30.00"),
      ]),
      { collected: 70, returned: 30, held: 70 },
    );
    // Refunded in full: nothing is held any more, and the 100 went back.
    assert.deepEqual(
      getDepositTotals([
        {
          id: "card",
          type: "deposit",
          status: "refunded",
          amount: "0.00",
          stripePaymentIntentId: "pi_1",
        },
        refund("100.00"),
      ]),
      { collected: 0, returned: 100, held: 0 },
    );
  });

  test("returns linked to a deposit and returns made apart both go back", () => {
    assert.deepEqual(
      getDepositTotals([
        { id: "held", type: "deposit", status: "completed", amount: "100.00" },
        {
          id: "linked",
          type: "deposit_return",
          status: "completed",
          amount: "30.00",
          refundOfPaymentId: "held",
        },
        { id: "apart", type: "deposit_return", status: "completed", amount: "20.00" },
      ]),
      { collected: 100, returned: 50, held: 50 },
    );
  });
});

describe("getDamageFees", () => {
  test("sums damage fees and subtracts their refunds", () => {
    assert.equal(
      getDamageFees([
        { id: "a", type: "damage", status: "completed", amount: "30" },
        { id: "b", type: "rental", status: "completed", amount: "10", refundOfPaymentId: "a" },
        { id: "c", type: "damage", status: "pending", amount: "99" },
      ]),
      20,
    );
  });
});

describe("getDepositStillToReturn", () => {
  // #2026-0005: 950 collected, 80 of damages, 870 given back.
  const deposit = { id: "d", type: "deposit", status: "completed", amount: "950" };
  const damage = { id: "g", type: "damage", status: "completed", amount: "80" };

  test("the deposit held, less the damages declared", () => {
    assert.equal(getDepositStillToReturn([deposit]), 950);
    assert.equal(getDepositStillToReturn([deposit, damage]), 870);
  });

  test("nothing is left once the suggested amount is returned", () => {
    const back = { id: "r", type: "deposit_return", status: "completed", amount: "870" };
    assert.equal(getDepositStillToReturn([deposit, damage, back]), 0);
    // The held amount alone would still say 80.
    assert.equal(getDepositTotals([deposit, damage, back]).held, 80);
  });

  test("never below zero when the damages exceed the deposit", () => {
    const bigDamage = { id: "g", type: "damage", status: "completed", amount: "1200" };
    assert.equal(getDepositStillToReturn([deposit, bigDamage]), 0);
  });
});

describe("getReservationMoneyBadge", () => {
  const reading = {
    rentalAmount: 171.5,
    rentalPaid: 0,
    depositAmount: 950,
    depositCollected: 0,
    depositReturned: 0,
    depositStillToReturn: 0,
  };

  test("a confirmed reservation reads the rental first, then the deposit to collect", () => {
    assert.equal(getReservationMoneyBadge({ ...reading, status: "confirmed" }), "unpaid");
    assert.equal(
      getReservationMoneyBadge({ ...reading, status: "confirmed", rentalPaid: 60 }),
      "partial",
    );
    assert.equal(
      getReservationMoneyBadge({ ...reading, status: "confirmed", rentalPaid: 171.5 }),
      "depositToCollect",
    );
  });

  test("a deposit collected before the items are back is simply held", () => {
    const paid = { ...reading, rentalPaid: 171.5, depositCollected: 950, depositStillToReturn: 950 };
    assert.equal(getReservationMoneyBadge({ ...paid, status: "confirmed" }), "paid");
    assert.equal(getReservationMoneyBadge({ ...paid, status: "ongoing" }), "paid");
    assert.equal(getReservationMoneyBadge({ ...paid, status: "completed" }), "depositToReturn");
  });

  test("a completed reservation whose deposit went back, damages kept, reads returned", () => {
    assert.equal(
      getReservationMoneyBadge({
        ...reading,
        status: "completed",
        rentalPaid: 171.5,
        depositCollected: 950,
        depositReturned: 870,
        depositStillToReturn: 0,
      }),
      "depositReturned",
    );
  });

  test("a request or a quote asks for nothing", () => {
    assert.equal(getReservationMoneyBadge({ ...reading, status: "pending" }), null);
    assert.equal(getReservationMoneyBadge({ ...reading, status: "quote" }), null);
    assert.equal(
      getReservationMoneyBadge({ ...reading, status: "pending", rentalPaid: 171.5 }),
      "paid",
    );
  });

  test("a cancelled or refused reservation reads to refund while money is held", () => {
    assert.equal(getReservationMoneyBadge({ ...reading, status: "cancelled" }), null);
    assert.equal(getReservationMoneyBadge({ ...reading, status: "rejected" }), null);
    // #2026-0007: 239.56 paid, half refunded.
    assert.equal(
      getReservationMoneyBadge({ ...reading, status: "cancelled", rentalPaid: 119.78 }),
      "toRefund",
    );
    assert.equal(
      getReservationMoneyBadge({
        ...reading,
        status: "declined",
        depositCollected: 950,
        depositStillToReturn: 950,
      }),
      "toRefund",
    );
  });

  test("without a status, money is read as owed", () => {
    assert.equal(getReservationMoneyBadge({ ...reading, rentalPaid: 171.5 }), "depositToCollect");
    assert.equal(
      getReservationMoneyBadge({
        ...reading,
        rentalPaid: 171.5,
        depositCollected: 950,
        depositStillToReturn: 950,
      }),
      "depositToReturn",
    );
  });
});

describe("getCustomerPaymentRows", () => {
  test("drops a captured hold once the capture row exists", () => {
    const hold = { id: "h", type: "deposit_hold", status: "completed", amount: "100" };
    const capture = { id: "c", type: "deposit_capture", status: "completed", amount: "40" };
    assert.deepEqual(getCustomerPaymentRows([hold, capture], "pi_hold"), [capture]);
    assert.deepEqual(getCustomerPaymentRows([hold], "pi_hold"), [hold]);
    const live = { id: "h", type: "deposit_hold", status: "authorized", amount: "100" };
    assert.deepEqual(getCustomerPaymentRows([live], "pi_hold"), [live]);
  });

  test("of the deposit holds, the customer reads the one their card carries, and its release", () => {
    const row = (id: string, status: string, values: Record<string, unknown> = {}) => ({
      id,
      type: "deposit_hold",
      status,
      amount: "100",
      stripePaymentIntentId: `pi_${id}`,
      ...values,
    });
    const rental = { id: "r", type: "rental", status: "completed", amount: "80" };
    const held = row("held", "authorized");
    const released = row("released", "cancelled");
    const rows = [
      rental,
      // Asked by the store, never confirmed by Stripe.
      row("attempt", "pending", { stripePaymentIntentId: null }),
      row("refused", "failed"),
      // A second authorization, being released.
      row("second", "authorized", { releaseOwedAt: new Date() }),
      // A PaymentIntent that never was the reservation's hold.
      row("never", "cancelled"),
    ];

    assert.deepEqual(getCustomerPaymentRows([...rows, held], "pi_held"), [rental, held]);
    assert.deepEqual(getCustomerPaymentRows([...rows, released], "pi_released"), [
      rental,
      released,
    ]);
    assert.deepEqual(getCustomerPaymentRows(rows, null), [rental]);
  });

  test("a refund is any row pointing at another, or a deposit return", () => {
    assert.equal(
      isRefundRow({ type: "rental", status: "completed", amount: 1, refundOfPaymentId: "a" }),
      true,
    );
    assert.equal(isRefundRow({ type: "deposit_return", status: "completed", amount: 1 }), true);
    assert.equal(isRefundRow({ type: "rental", status: "completed", amount: 1 }), false);
    assert.equal(isRefundRow(stripeRefund("30")), true);
  });
});

describe("a refund that failed", () => {
  const failed = { ...stripeRefund("60.00"), status: "failed" };
  const charge = {
    id: "pay_charge",
    type: "rental",
    status: "completed",
    amount: "100.00",
    stripePaymentIntentId: "pi_1",
    stripeCheckoutSessionId: null,
    stripeRefundId: null,
  };

  test("is told apart from one that gave money back, and from a payment that failed", () => {
    assert.equal(isFailedRefundRow(failed), true);
    assert.equal(isFailedRefundRow({ ...failed, refundOfPaymentId: "pay_charge" }), true);
    assert.equal(isFailedRefundRow(stripeRefund("60.00")), false);
    assert.equal(isFailedRefundRow({ ...charge, status: "failed" }), false);
  });

  test("is not shown to the customer as money given back", () => {
    assert.deepEqual(
      getCustomerPaymentRows([charge, failed, stripeRefund("10.00")], null).map(
        (row) => row.status,
      ),
      ["completed", "completed"],
    );
  });
});
