import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const require = createRequire(import.meta.url);
const utils: Record<string, unknown> = require("@louez/utils");

mock.module("@louez/utils", { namedExports: utils });

const {
  depositLedger,
  depositReturnDeadlineDays,
  depositReturnDeadlineOf,
  depositReturnDueAt,
  depositReturnFollowUp,
  depositSources,
  takeFromDeposit,
} = await import("./deposit-returns");
const { depositBalance, depositReturnAmount } = await import("./payment-amount");

type Row = Parameters<typeof depositLedger>[0][number];

// A reservation's deposit read from its payments as they are: what a card
// hold is (no money), what was collected by hand or captured from a card
// hold, what the store keeps for damages, what was given back, and what is
// left, due a number of calendar days after the return in the store's time
// zone. The ceiling of a deposit return (`depositBalance`) is the same money.

let sequence = 0;
const CREATED = new Date("2026-11-01T10:00:00Z");

function row(type: string, amount: string, overrides: Partial<Row> = {}): Row {
  return {
    id: `pay_${++sequence}`,
    type,
    status: "completed",
    amount,
    method: "cash",
    currency: "EUR",
    refundOfPaymentId: null,
    retainedFromPaymentId: null,
    keptAmount: null,
    stripeRefundId: null,
    stripePaymentIntentId: null,
    stripeCheckoutSessionId: null,
    releaseOwedAt: null,
    createdAt: CREATED,
    ...overrides,
  };
}

const stripe = (type: string, amount: string, overrides: Partial<Row> = {}) =>
  row(type, amount, { method: "stripe", stripePaymentIntentId: `pi_${sequence}`, ...overrides });

/** A Stripe refund of `of`, as the webhook writes it: its own row, the charge netted. */
const stripeRefund = (of: Row, amount: string) =>
  row("deposit_return", amount, {
    method: "stripe",
    currency: of.currency,
    stripeRefundId: `re_${sequence}`,
    refundOfPaymentId: of.id,
  });

const hold = (amount: string, status: string, overrides: Partial<Row> = {}) =>
  stripe("deposit_hold", amount, { status, ...overrides });

/** The ledger, whose figures add up: what was collected is kept, given back or still owed. */
const ledgerOf = (rows: Row[], currency = "EUR") => {
  const ledger = depositLedger(rows, currency);
  assert.equal(ledger.collected, ledger.retained + ledger.returned + ledger.remaining);
  return ledger;
};

describe("the deposit a reservation's payments hold", () => {
  test("cash received and nothing given back: all of it is still to give back", () => {
    assert.deepEqual(ledgerOf([row("deposit", "300.00")]), {
      heldOnCard: 0,
      collected: 30_000,
      retained: 0,
      returned: 0,
      remaining: 30_000,
    });
  });

  test("a bank transfer counts the same as cash", () => {
    const ledger = ledgerOf([
      row("deposit", "150.50", { method: "transfer" }),
      row("deposit", "49.50", { method: "transfer" }),
    ]);
    assert.equal(ledger.collected, 20_000);
    assert.equal(ledger.remaining, 20_000);
  });

  test("a card hold still held is no money: nothing collected, nothing to give back", () => {
    const ledger = ledgerOf([hold("300.00", "authorized")]);
    assert.deepEqual(ledger, {
      heldOnCard: 30_000,
      collected: 0,
      retained: 0,
      returned: 0,
      remaining: 0,
    });
  });

  test("a second hold on its way out, an attempt, a refusal and a release hold nothing", () => {
    const ledger = ledgerOf([
      hold("300.00", "authorized", { releaseOwedAt: CREATED }),
      hold("300.00", "pending"),
      hold("300.00", "failed"),
      hold("300.00", "cancelled"),
    ]);
    assert.equal(ledger.heldOnCard, 0);
    assert.equal(ledger.collected, 0);
  });

  test("a captured hold is money collected, to give back unless kept for damages or refunded", () => {
    const captured = [hold("300.00", "completed"), stripe("deposit_capture", "120.00")];
    assert.deepEqual(ledgerOf(captured), {
      heldOnCard: 0,
      collected: 12_000,
      retained: 0,
      returned: 0,
      remaining: 12_000,
    });
    // The damages recorded on the reservation are what the store keeps of it.
    assert.deepEqual(ledgerOf([...captured, row("damage", "120.00")]), {
      heldOnCard: 0,
      collected: 12_000,
      retained: 12_000,
      returned: 0,
      remaining: 0,
    });
  });

  test("a capture of late fees and damages leaves nothing to give back, with no damage recorded", () => {
    const capture = stripe("deposit_capture", "30.00", { keptAmount: "10.00" });
    const fee = row("late_fee", "20.00", { retainedFromPaymentId: capture.id });
    assert.deepEqual(ledgerOf([hold("300.00", "completed"), capture, fee]), {
      heldOnCard: 0,
      collected: 3_000,
      retained: 3_000,
      returned: 0,
      remaining: 0,
    });
    // Late fees taken and owed no more: what was taken for them goes back.
    assert.equal(ledgerOf([capture]).remaining, 2_000);
  });

  test("a capture refunded in part through Stripe: collected as taken, the refund given back", () => {
    // The webhook netted the capture from 120 to 90 and wrote the refund's row.
    const capture = stripe("deposit_capture", "90.00");
    const ledger = ledgerOf([capture, stripeRefund(capture, "30.00")]);
    assert.deepEqual(ledger, {
      heldOnCard: 0,
      collected: 12_000,
      retained: 0,
      returned: 3_000,
      remaining: 9_000,
    });
  });

  test("a Stripe refund still pending at Stripe is given back already, as Stripe counts it", () => {
    // Stripe takes a refund off its charge as soon as it is created: the webhook
    // netted the capture from 120 to 90 while the refund is still pending.
    const capture = stripe("deposit_capture", "90.00");
    const pending = { ...stripeRefund(capture, "30.00"), status: "pending" };
    assert.deepEqual(ledgerOf([capture, pending]), {
      heldOnCard: 0,
      collected: 12_000,
      retained: 0,
      returned: 3_000,
      remaining: 9_000,
    });
    // A refund recorded by hand and still pending gives nothing back yet.
    const cash = row("deposit", "100.00");
    const byHand = row("deposit_return", "40.00", {
      status: "pending",
      refundOfPaymentId: cash.id,
    });
    assert.deepEqual(depositBalance([cash, byHand], "EUR"), {
      collected: 10_000,
      returned: 0,
      returnable: 10_000,
    });
  });

  test("damages are taken from the deposit still held", () => {
    const ledger = ledgerOf([row("deposit", "500.00"), row("damage", "120.00")]);
    assert.equal(ledger.collected, 50_000);
    assert.equal(ledger.retained, 12_000);
    assert.equal(ledger.remaining, 38_000);
  });

  test("damages above the deposit keep it whole, never more", () => {
    const ledger = ledgerOf([row("deposit", "100.00"), row("damage", "250.00")]);
    assert.equal(ledger.retained, 10_000);
    assert.equal(ledger.remaining, 0);
  });

  test("damages refunded are no longer kept", () => {
    const damage = row("damage", "120.00");
    const ledger = ledgerOf([
      row("deposit", "500.00"),
      damage,
      row("rental", "120.00", { refundOfPaymentId: damage.id }),
    ]);
    assert.equal(ledger.retained, 0);
    assert.equal(ledger.remaining, 50_000);
  });

  test("a late fee kept from the deposit is kept, one paid apart is not", () => {
    const deposit = row("deposit", "300.00");
    const kept = ledgerOf([
      deposit,
      row("late_fee", "45.00", { method: "other", retainedFromPaymentId: deposit.id }),
      row("late_fee", "20.00"),
    ]);
    assert.equal(kept.retained, 4_500);
    assert.equal(kept.remaining, 25_500);
    const capture = stripe("deposit_capture", "100.00");
    const mixed = ledgerOf([
      hold("300.00", "completed"),
      capture,
      row("damage", "55.00"),
      row("late_fee", "45.00", { method: "other", retainedFromPaymentId: capture.id }),
    ]);
    assert.equal(mixed.retained, 10_000);
    assert.equal(mixed.remaining, 0);
  });

  test("a partial return leaves the rest to give back", () => {
    const ledger = ledgerOf([row("deposit", "300.00"), row("deposit_return", "100.00")]);
    assert.equal(ledger.returned, 10_000);
    assert.equal(ledger.remaining, 20_000);
  });

  test("a full return, damages taken, leaves nothing", () => {
    const ledger = ledgerOf([
      row("deposit", "500.00"),
      row("damage", "120.00"),
      row("deposit_return", "380.00"),
    ]);
    assert.deepEqual(ledger, {
      heldOnCard: 0,
      collected: 50_000,
      retained: 12_000,
      returned: 38_000,
      remaining: 0,
    });
  });

  test("rows not completed count for nothing", () => {
    const ledger = ledgerOf([
      row("deposit", "300.00", { status: "pending" }),
      row("deposit", "200.00"),
      row("deposit_return", "50.00", { status: "failed" }),
      row("damage", "20.00", { status: "cancelled" }),
    ]);
    assert.equal(ledger.collected, 20_000);
    assert.equal(ledger.returned, 0);
    assert.equal(ledger.remaining, 20_000);
  });

  test("cents add up exactly: 0.30 less 0.10 leaves 0.20", () => {
    const ledger = ledgerOf([row("deposit", "0.30"), row("deposit_return", "0.10")]);
    assert.equal(ledger.remaining, 20);
  });
});

describe("a deposit return's ceiling is the deposit still held", () => {
  test("cash received and a capture refunded through Stripe: the cash can still be given back", () => {
    // €100 in cash, and a €100 capture refunded in full through Stripe: the
    // webhook brought the capture down to zero and wrote its refund's row.
    const capture = stripe("deposit_capture", "0.00", { status: "refunded" });
    const rows = [row("deposit", "100.00"), capture, stripeRefund(capture, "100.00")];
    const balance = depositBalance(rows, "EUR");
    assert.deepEqual(balance, { collected: 20_000, returned: 10_000, returnable: 10_000 });
    assert.deepEqual(depositReturnAmount("100.00", "EUR", balance.returnable), {
      ok: true,
      amount: "100.00",
    });
    // What the follow-up asks to give back is what the return takes.
    assert.equal(ledgerOf(rows).remaining, balance.returnable);
  });

  test("a capture not refunded can be given back too; a card hold still held cannot", () => {
    const rows = [stripe("deposit_capture", "80.00"), hold("300.00", "authorized")];
    assert.equal(depositBalance(rows, "EUR").returnable, 8_000);
    assert.deepEqual(depositReturnAmount("80.01", "EUR", 8_000), {
      ok: false,
      refusal: "exceeds_balance",
    });
  });
});

describe("a payment in another currency than the reservation's", () => {
  test("counts for nothing, nor does a refund of it: no dollar is read as euros", () => {
    const dollars = stripe("deposit_capture", "90.00", { currency: "USD" });
    const rows = [
      row("deposit", "100.00"),
      dollars,
      stripeRefund(dollars, "10.00"),
      hold("50.00", "authorized", { currency: "USD" }),
    ];
    assert.deepEqual(ledgerOf(rows), {
      heldOnCard: 0,
      collected: 10_000,
      retained: 0,
      returned: 0,
      remaining: 10_000,
    });
    assert.equal(depositBalance(rows, "EUR").returnable, 10_000);
  });

  test("a damage in another currency keeps nothing of the deposit", () => {
    const ledger = ledgerOf([
      row("deposit", "100.00"),
      stripe("damage", "40.00", { currency: "USD" }),
    ]);
    assert.equal(ledger.retained, 0);
    assert.equal(ledger.remaining, 10_000);
  });
});

describe("the follow-up of a returned reservation's deposit", () => {
  const returnedAt = new Date("2026-11-10T15:00:00Z");
  const cash = [row("deposit", "300.00"), row("deposit_return", "100.00")];
  const PARIS = { days: 14, timezone: "Europe/Paris" };
  const followUp = (now: Date, rows: Row[] = cash, deadline = PARIS) =>
    depositReturnFollowUp({ rows, returnedAt, deadline, currency: "EUR", now });

  test("due back the given number of calendar days after the return", () => {
    assert.deepEqual(
      depositReturnDueAt(returnedAt, 14, "Europe/Paris"),
      new Date("2026-11-24T15:00:00Z"),
    );
  });

  test("a calendar day across a change of clocks keeps the time of day in the store's time zone", () => {
    // Saturday 28 March 2026, 23:30 in Paris (UTC+1); the clocks go forward that night.
    const beforeSpring = new Date("2026-03-28T22:30:00Z");
    // Due on Sunday 29 March, 23:30 in Paris (UTC+2): not on Monday 30 March, 00:30.
    assert.deepEqual(
      depositReturnDueAt(beforeSpring, 1, "Europe/Paris"),
      new Date("2026-03-29T21:30:00Z"),
    );
    // Saturday 24 October 2026, 23:30 in Paris (UTC+2); the clocks go back that night.
    assert.deepEqual(
      depositReturnDueAt(new Date("2026-10-24T21:30:00Z"), 1, "Europe/Paris"),
      new Date("2026-10-25T22:30:00Z"),
    );
    // Without a time zone Louez knows, in UTC.
    for (const zone of [null, "Not/AZone"]) {
      assert.deepEqual(depositReturnDueAt(beforeSpring, 1, zone), new Date("2026-03-29T22:30:00Z"));
    }
  });

  test("before the due date: due, with the breakdown in the reservation's currency", () => {
    assert.deepEqual(followUp(new Date("2026-11-20T09:00:00Z")), {
      status: "due",
      currency: "EUR",
      heldOnCard: "0.00",
      collected: "300.00",
      retained: "0.00",
      returned: "100.00",
      remaining: "200.00",
      returnedAt,
      dueAt: new Date("2026-11-24T15:00:00Z"),
      daysOverdue: 0,
      deadlineDays: 14,
    });
  });

  test("at the due date exactly it is still due; the next instant it is overdue", () => {
    const dueAt = new Date("2026-11-24T15:00:00Z");
    assert.equal(followUp(dueAt)?.status, "due");
    const late = followUp(new Date(dueAt.getTime() + 1));
    assert.equal(late?.status, "overdue");
    assert.equal(late?.daysOverdue, 1);
  });

  test("days overdue count a day begun", () => {
    const dueAt = new Date("2026-11-24T15:00:00Z").getTime();
    assert.equal(followUp(new Date(dueAt + 86_400_000))?.daysOverdue, 1);
    assert.equal(followUp(new Date(dueAt + 86_400_001))?.daysOverdue, 2);
    assert.equal(followUp(new Date(dueAt + 10 * 86_400_000))?.daysOverdue, 10);
  });

  test("nothing left to give back is settled, whenever it is read", () => {
    const settled = followUp(new Date("2027-02-01T00:00:00Z"), [
      row("deposit", "300.00"),
      row("deposit_return", "300.00"),
    ]);
    assert.equal(settled?.status, "settled");
    assert.equal(settled?.remaining, "0.00");
    assert.equal(settled?.daysOverdue, 0);
  });

  test("an uncaptured card hold is never overdue", () => {
    const held = followUp(new Date("2027-02-01T00:00:00Z"), [hold("300.00", "authorized")]);
    assert.equal(held?.status, "settled");
    assert.equal(held?.heldOnCard, "300.00");
    assert.equal(held?.remaining, "0.00");
  });

  test("a captured hold neither kept for damages nor refunded is overdue past the deadline", () => {
    const captured = [hold("300.00", "completed"), stripe("deposit_capture", "300.00")];
    const late = followUp(new Date("2027-02-01T00:00:00Z"), captured);
    assert.equal(late?.status, "overdue");
    assert.equal(late?.collected, "300.00");
    assert.equal(late?.remaining, "300.00");
    const kept = followUp(new Date("2027-02-01T00:00:00Z"), [...captured, row("damage", "300.00")]);
    assert.equal(kept?.status, "settled");
    assert.equal(kept?.retained, "300.00");
  });

  test("a reservation without any deposit has no follow-up", () => {
    assert.equal(followUp(new Date(), [row("rental", "80.00")]), null);
    assert.equal(followUp(new Date(), []), null);
  });
});

describe("the store's deadline", () => {
  test("a whole number of days from 1 to 365", () => {
    assert.equal(depositReturnDeadlineDays({ depositReturnDeadlineDays: 14 }), 14);
    assert.equal(depositReturnDeadlineDays({ depositReturnDeadlineDays: 1 }), 1);
    assert.equal(depositReturnDeadlineDays({ depositReturnDeadlineDays: 365 }), 365);
    assert.deepEqual(
      depositReturnDeadlineOf({ depositReturnDeadlineDays: 14, timezone: "Europe/Paris" }),
      { days: 14, timezone: "Europe/Paris" },
    );
  });

  test("none, or a value Louez does not take, follows nothing", () => {
    for (const value of [undefined, null, 0, -3, 1.5, 366, Number.NaN, "14"]) {
      assert.equal(
        depositReturnDeadlineDays({ depositReturnDeadlineDays: value as number | null }),
        null,
        String(value),
      );
    }
    assert.equal(depositReturnDeadlineDays(null), null);
    assert.equal(depositReturnDeadlineOf(undefined), null);
  });
});

describe("what each deposit payment still holds for a late fee", () => {
  const sources = (rows: Row[], asked?: Map<string, number>) =>
    depositSources(rows, "EUR", asked).map(({ available }) => available);

  test("its own late fees, refunds and damages come off each, the money received by hand first", () => {
    const small = row("deposit", "30.00");
    const large = row("deposit", "50.00");
    const capture = stripe("deposit_capture", "80.00", { keptAmount: "25.00" });
    const fee = row("late_fee", "20.00", { retainedFromPaymentId: large.id });
    const back = row("deposit_return", "5.00", { refundOfPaymentId: small.id });
    const rows = [capture, small, large, fee, back];
    assert.deepEqual(sources(rows), [3_000, 2_500, 5_500]);
    // A Stripe refund of the capture asked and not made yet.
    assert.deepEqual(sources(rows, new Map([[capture.id, 1_000]])), [3_000, 2_500, 4_500]);
    // Another currency, a hold and a payment refunded whole hold nothing.
    assert.deepEqual(
      sources([
        hold("300.00", "authorized"),
        stripe("deposit_capture", "0.00", { status: "refunded" }),
        stripe("deposit", "90.00", { currency: "USD" }),
      ]),
      [],
    );
  });

  test("an amount is taken whole from one that holds it, else from several, none above what it holds", () => {
    const held = [
      { paymentId: "a", available: 5_000 },
      { paymentId: "b", available: 3_000 },
    ];
    assert.deepEqual(takeFromDeposit(3_000, held), [{ paymentId: "a", amount: 3_000 }]);
    assert.deepEqual(takeFromDeposit(6_000, held), [
      { paymentId: "a", amount: 5_000 },
      { paymentId: "b", amount: 1_000 },
    ]);
    assert.deepEqual(takeFromDeposit(2_000, [held[1]!, held[0]!]), [
      { paymentId: "b", amount: 2_000 },
    ]);
    assert.equal(takeFromDeposit(8_001, held), null);
    assert.equal(takeFromDeposit(1, []), null);
  });
});
