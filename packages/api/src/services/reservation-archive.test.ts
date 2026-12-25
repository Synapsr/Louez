import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

import type { ArchiveFacts, ArchivePaymentRow } from "./reservation-archive";

// @louez/utils and @louez/types are CommonJS workspace packages: their named
// exports are not statically visible to the ESM loader, so hand them over
// through require.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const { archiveBlockers, CUSTOMER_INTENT_CONFIRMABLE_MS, readArchiveBlockers } =
  await import("./reservation-archive");

// What keeps a reservation out of the archive, decided on its facts alone: the
// database test (routers/dashboard/reservation-archive.db.test.ts) reads them
// under the reservation's lock.

const NOW = new Date("2030-06-10T12:00:00Z");
const LATER = new Date("2030-06-20T12:00:00Z");
const EARLIER = new Date("2030-06-01T12:00:00Z");

let counter = 0;
const row = (values: Partial<ArchivePaymentRow> & Pick<ArchivePaymentRow, "type" | "amount">) => ({
  id: `pay_${++counter}`,
  status: "completed",
  method: "cash",
  currency: "EUR",
  refundOfPaymentId: null,
  retainedFromPaymentId: null,
  stripeRefundId: null,
  stripePaymentIntentId: null,
  stripeCheckoutSessionId: null,
  releaseOwedAt: null,
  authorizationExpiresAt: null,
  ...values,
});

const facts = (values: Partial<ArchiveFacts> = {}): ArchiveFacts => ({
  status: "completed",
  totalAmount: "70.00",
  currency: "EUR",
  depositStatus: "pending",
  depositAuthorizationExpiresAt: null,
  payments: [row({ type: "rental", amount: "70.00" })],
  lateFees: [],
  openPaymentRequests: 0,
  pendingRefundOperations: 0,
  pendingExtensionRefunds: 0,
  customerIntents: [],
  ...values,
});

describe("archiveBlockers", () => {
  test("a closed reservation with its money settled has none", () => {
    assert.deepEqual(archiveBlockers(facts(), NOW), []);
    for (const status of ["cancelled", "rejected", "declined"] as const) {
      assert.deepEqual(archiveBlockers(facts({ status, payments: [] }), NOW), [], status);
    }
  });

  test("an open status is a blocker of its own", () => {
    for (const status of ["pending", "quote", "confirmed", "ongoing"] as const) {
      assert.deepEqual(archiveBlockers(facts({ status }), NOW), ["open_status"], status);
    }
  });

  test("the rental's balance is read as the reservation's page reads it", () => {
    assert.deepEqual(
      archiveBlockers(facts({ payments: [row({ type: "rental", amount: "69.99" })] }), NOW),
      ["balance_due"],
    );
    // Paid in another currency: it does not settle the rental (M6).
    assert.deepEqual(
      archiveBlockers(
        facts({
          payments: [row({ type: "rental", amount: "70.00", method: "stripe", currency: "USD" })],
        }),
        NOW,
      ),
      ["balance_due"],
    );
    // A leftover below the currency's minor unit is settled: ¥0.60 of ¥100.60.
    assert.deepEqual(
      archiveBlockers(
        facts({
          currency: "JPY",
          totalAmount: "100.60",
          payments: [row({ type: "rental", amount: "100.00" })],
        }),
        NOW,
      ),
      [],
    );
    assert.deepEqual(archiveBlockers(facts({ openPaymentRequests: 1 }), NOW), ["balance_due"]);
  });

  test("a late fee still owed is a balance due, apart from the rental", () => {
    const rental = row({ type: "rental", amount: "70.00" });
    const lateFees = [{ amount: "15.00", cancelledAt: null }];
    assert.deepEqual(archiveBlockers(facts({ lateFees }), NOW), ["balance_due"]);
    const paid = (amount: string) => [rental, row({ type: "late_fee", amount })];
    assert.deepEqual(archiveBlockers(facts({ lateFees, payments: paid("14.99") }), NOW), [
      "balance_due",
    ]);
    assert.deepEqual(archiveBlockers(facts({ lateFees, payments: paid("15.00") }), NOW), []);
    assert.deepEqual(
      archiveBlockers(facts({ lateFees: [{ amount: "15.00", cancelledAt: EARLIER }] }), NOW),
      [],
      "the return it came from was undone",
    );
    assert.deepEqual(
      archiveBlockers(facts({ lateFees, status: "cancelled", payments: [] }), NOW),
      [],
    );
  });

  test("a late fee kept from the deposit settles both: the rest given back, nothing is held", () => {
    const rental = row({ type: "rental", amount: "70.00" });
    const deposit = row({ id: "dep_kept", type: "deposit", amount: "100.00" });
    const kept = row({
      type: "late_fee",
      amount: "15.00",
      method: "other",
      retainedFromPaymentId: deposit.id,
    });
    const lateFees = [{ amount: "15.00", cancelledAt: null }];
    const held = facts({ lateFees, payments: [rental, deposit, kept] });
    assert.deepEqual(archiveBlockers(held, NOW), ["deposit_held"]);
    const returned = row({ type: "deposit_return", amount: "85.00" });
    assert.deepEqual(
      archiveBlockers(facts({ ...held, payments: [...held.payments, returned] }), NOW),
      [],
    );
  });

  test("deposit money is counted to the cent, refunds of it netted", () => {
    const deposits = [
      row({ id: "dep_1", type: "deposit", amount: "0.10" }),
      row({ id: "dep_2", type: "deposit", amount: "0.20" }),
    ];
    const returned = row({ type: "deposit_return", amount: "0.30", refundOfPaymentId: null });
    assert.deepEqual(
      archiveBlockers(
        facts({ payments: [row({ type: "rental", amount: "70.00" }), ...deposits, returned] }),
        NOW,
      ),
      [],
      "0.10 + 0.20 returned as 0.30 holds nothing",
    );
    assert.deepEqual(
      archiveBlockers(
        facts({ payments: [row({ type: "rental", amount: "70.00" }), ...deposits] }),
        NOW,
      ),
      ["deposit_held"],
    );
  });

  test("a card authorization holds while it is valid; an unsettled attempt holds", () => {
    assert.deepEqual(
      archiveBlockers(
        facts({ depositStatus: "authorized", depositAuthorizationExpiresAt: LATER }),
        NOW,
      ),
      ["deposit_held"],
    );
    assert.deepEqual(
      archiveBlockers(
        facts({ depositStatus: "authorized", depositAuthorizationExpiresAt: null }),
        NOW,
      ),
      ["deposit_held"],
      "no expiry known: held",
    );
    assert.deepEqual(
      archiveBlockers(
        facts({ depositStatus: "authorized", depositAuthorizationExpiresAt: EARLIER }),
        NOW,
      ),
      [],
    );
    const hold = (values: Partial<ArchivePaymentRow>) =>
      facts({
        payments: [
          row({ type: "rental", amount: "70.00" }),
          row({ type: "deposit_hold", amount: "50.00", method: "stripe", ...values }),
        ],
      });
    assert.deepEqual(archiveBlockers(hold({ status: "pending" }), NOW), ["deposit_held"]);
    assert.deepEqual(
      archiveBlockers(hold({ status: "authorized", releaseOwedAt: EARLIER }), NOW),
      ["deposit_held"],
      "a second authorization on its way out still holds the money",
    );
    assert.deepEqual(
      archiveBlockers(hold({ status: "authorized", authorizationExpiresAt: EARLIER }), NOW),
      [],
    );
    for (const status of ["failed", "completed", "cancelled"]) {
      assert.deepEqual(archiveBlockers(hold({ status }), NOW), [], status);
    }
  });

  test("a PaymentIntent handed to the customer for the deposit holds while they may confirm it", () => {
    // Handed an hour before now.
    const handed = {
      paymentIntentId: "pi_customer",
      createdAt: new Date(NOW.getTime() - 3_600_000),
    };
    const withIntent = (payments: ArchivePaymentRow[]) =>
      facts({
        payments: [row({ type: "rental", amount: "70.00" }), ...payments],
        customerIntents: [handed],
      });
    assert.deepEqual(archiveBlockers(withIntent([]), NOW), ["deposit_held"]);
    const end = handed.createdAt.getTime() + CUSTOMER_INTENT_CONFIRMABLE_MS;
    assert.deepEqual(archiveBlockers(withIntent([]), new Date(end - 1)), ["deposit_held"]);
    assert.deepEqual(
      archiveBlockers(withIntent([]), new Date(end)),
      [],
      "its page no longer hands it out or confirms it",
    );
    const holdOf = (status: string) =>
      row({
        type: "deposit_hold",
        amount: "50.00",
        method: "stripe",
        status,
        stripePaymentIntentId: handed.paymentIntentId,
      });
    assert.deepEqual(
      archiveBlockers(withIntent([holdOf("failed")]), NOW),
      ["deposit_held"],
      "a declined card may be tried again on the same PaymentIntent",
    );
    for (const status of ["completed", "cancelled"]) {
      assert.deepEqual(archiveBlockers(withIntent([holdOf(status)]), NOW), [], status);
    }
    assert.deepEqual(
      archiveBlockers(
        withIntent([{ ...holdOf("failed"), stripePaymentIntentId: "pi_other" }]),
        NOW,
      ),
      ["deposit_held"],
      "another PaymentIntent's row says nothing of this one",
    );
  });

  test("a refund on its way: an operation, a pending refund row, an extension's refund", () => {
    assert.deepEqual(archiveBlockers(facts({ pendingRefundOperations: 1 }), NOW), [
      "refund_pending",
    ]);
    assert.deepEqual(archiveBlockers(facts({ pendingExtensionRefunds: 1 }), NOW), [
      "refund_pending",
    ]);
    const charge = row({
      type: "rental",
      amount: "70.00",
      method: "stripe",
      stripePaymentIntentId: "pi_1",
    });
    const stripeRefund = row({
      type: "rental",
      amount: "10.00",
      method: "stripe",
      status: "pending",
      stripeRefundId: "re_1",
    });
    assert.deepEqual(archiveBlockers(facts({ payments: [charge, stripeRefund] }), NOW), [
      "refund_pending",
    ]);
    assert.deepEqual(
      archiveBlockers(facts({ payments: [charge, { ...stripeRefund, status: "completed" }] }), NOW),
      [],
    );
  });

  test("readArchiveBlockers reuses prefetched payments, late fees and activity without re-querying them", async () => {
    let selectCount = 0;
    const executor = {
      select: () => {
        selectCount += 1;
        return {
          from: () => ({
            where: () => Promise.resolve([{ count: 0 }]),
          }),
        };
      },
    } as never;

    const reservation = {
      id: "res_prefetched",
      status: "completed" as const,
      totalAmount: "70.00",
      currency: "EUR",
      depositStatus: "pending",
      depositAuthorizationExpiresAt: null,
    };

    const blockers = await readArchiveBlockers(executor, reservation, {
      payments: [row({ type: "rental", amount: "70.00" })],
      lateFees: [],
      activity: [
        {
          activityType: "modified",
          metadata: { kind: "rental_extension", status: "refund_pending" },
          createdAt: new Date(),
        },
        {
          activityType: "payment_initiated",
          metadata: { kind: "deposit_customer_intent", paymentIntentId: "pi_recent" },
          createdAt: new Date(),
        },
      ],
    });

    assert.equal(selectCount, 2, "only paymentRequests and paymentRefundOperations are queried");
    assert.deepEqual(blockers, ["deposit_held", "refund_pending"]);
  });
});
