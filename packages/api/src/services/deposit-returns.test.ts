import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const require = createRequire(import.meta.url);
const utils: Record<string, unknown> = require("@louez/utils");

mock.module("@louez/utils", { namedExports: utils });

const { depositLedger, depositReturnDeadlineDays, depositReturnDueAt, depositReturnFollowUp } =
  await import("./deposit-returns");

type Row = Parameters<typeof depositLedger>[0][number];

// A reservation's deposit read from its payments as they are: what a card
// hold is (no money), what was collected by hand or captured, what the store
// keeps for damages, what was given back, and what is left, due a number of
// calendar days after the return.

let sequence = 0;
const CREATED = new Date("2026-11-01T10:00:00Z");

function row(type: string, amount: string, overrides: Partial<Row> = {}): Row {
  return {
    id: `pay_${++sequence}`,
    type,
    status: "completed",
    amount,
    refundOfPaymentId: null,
    stripeRefundId: null,
    stripePaymentIntentId: null,
    stripeCheckoutSessionId: null,
    releaseOwedAt: null,
    createdAt: CREATED,
    ...overrides,
  };
}

/** A Stripe refund of `of`, as the webhook writes it: its own row, the charge netted. */
const stripeRefund = (of: Row, amount: string) =>
  row("deposit_return", amount, {
    stripeRefundId: `re_${sequence}`,
    refundOfPaymentId: of.id,
  });

const hold = (amount: string, status: string, overrides: Partial<Row> = {}) =>
  row("deposit_hold", amount, { status, stripePaymentIntentId: `pi_${sequence}`, ...overrides });

/** The ledger, whose figures add up: what was collected is kept, given back or still owed. */
const ledgerOf = (rows: Row[]) => {
  const ledger = depositLedger(rows);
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
    const ledger = ledgerOf([row("deposit", "150.50"), row("deposit", "49.50")]);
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

  test("a captured hold is collected and kept: the store took it for damages", () => {
    const captured = hold("300.00", "completed");
    const ledger = ledgerOf([captured, row("deposit_capture", "120.00")]);
    assert.deepEqual(ledger, {
      heldOnCard: 0,
      collected: 12_000,
      retained: 12_000,
      returned: 0,
      remaining: 0,
    });
  });

  test("a capture refunded in part through Stripe: collected as taken, the refund given back", () => {
    // The webhook netted the capture from 120 to 90 and wrote the refund's row.
    const capture = row("deposit_capture", "90.00", { stripePaymentIntentId: "pi_cap" });
    const ledger = ledgerOf([capture, stripeRefund(capture, "30.00")]);
    assert.deepEqual(ledger, {
      heldOnCard: 0,
      collected: 12_000,
      retained: 9_000,
      returned: 3_000,
      remaining: 0,
    });
  });

  test("damages are taken from the deposit received by hand", () => {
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

describe("the follow-up of a returned reservation's deposit", () => {
  const returnedAt = new Date("2026-11-10T15:00:00Z");
  const cash = [row("deposit", "300.00"), row("deposit_return", "100.00")];
  const followUp = (now: Date, rows: Row[] = cash, deadlineDays = 14) =>
    depositReturnFollowUp({ rows, returnedAt, deadlineDays, currency: "EUR", now });

  test("due back the given number of calendar days after the return", () => {
    assert.deepEqual(depositReturnDueAt(returnedAt, 14), new Date("2026-11-24T15:00:00Z"));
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

  test("a captured hold kept for damages is never overdue", () => {
    const captured = followUp(new Date("2027-02-01T00:00:00Z"), [
      hold("300.00", "completed"),
      row("deposit_capture", "300.00"),
    ]);
    assert.equal(captured?.status, "settled");
    assert.equal(captured?.collected, "300.00");
    assert.equal(captured?.retained, "300.00");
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
    assert.equal(depositReturnDeadlineDays(undefined), null);
  });
});
