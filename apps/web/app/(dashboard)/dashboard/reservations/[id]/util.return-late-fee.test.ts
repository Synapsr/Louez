import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { LateFee, LateFeePreview } from "@louez/api/contracts/late-fees";

import {
  LATE_FEE_BY_RULE,
  lateFeeStanding,
  lateFeeWaiveReasonOf,
  returnLateFee,
  undoesLateFee,
} from "./util.return-late-fee";

const preview = (values: Partial<LateFeePreview> = {}): LateFeePreview => ({
  currency: "EUR",
  dueAt: new Date("2030-06-02T16:00:00Z"),
  returnedAt: new Date("2030-06-03T19:00:00Z"),
  late: true,
  lateMinutes: 1620,
  computed: "45.00",
  maxAmount: null,
  suggestedOnly: false,
  ruleSnapshot: { method: "fixed_per_day", amount: "22.50", graceMinutes: 60, cap: null },
  ...values,
});

describe("the late fee of a return being recorded", () => {
  test("the amount on screen is the one sent", () => {
    const fee = returnLateFee(preview(), LATE_FEE_BY_RULE);
    assert.equal(fee.state, "charged");
    assert.equal(fee.amount, 45);
    assert.deepEqual(fee.request, { amount: "45.00" });
    assert.equal(fee.canConfirm, true);
  });

  test("nothing typed is no answer to a fee: it is cancelled with a reason", () => {
    const fee = returnLateFee(preview(), { kind: "amount", amount: 0 });
    assert.deepEqual([fee.zeroTyped, fee.canConfirm, fee.request], [true, false, undefined]);
    // Where the rule gives nothing, nothing is right.
    const none = returnLateFee(preview({ computed: "0.00" }), { kind: "amount", amount: 0 });
    assert.deepEqual([none.zeroTyped, none.canConfirm], [false, true]);
  });

  test("a return on time says it charges nothing, however long the dialog stays open", () => {
    for (const read of [null, preview({ late: false, computed: "0.00" })]) {
      const fee = returnLateFee(read, LATE_FEE_BY_RULE);
      assert.equal(fee.state, "none");
      assert.deepEqual(fee.request, { amount: "0" });
    }
  });

  test("an amount corrected by hand is sent, up to the cap", () => {
    const within = returnLateFee(preview({ maxAmount: "50.00" }), { kind: "amount", amount: 50 });
    assert.deepEqual(within.request, { amount: "50.00" });
    const above = returnLateFee(preview({ maxAmount: "50.00" }), { kind: "amount", amount: 50.01 });
    assert.equal(above.aboveCap, 50);
    assert.equal(above.request, undefined);
    assert.equal(above.canConfirm, false);
  });

  test("cancelled, the return waits for a reason", () => {
    const missing = returnLateFee(preview(), { kind: "waived", reason: " ", custom: true });
    assert.equal(missing.reasonMissing, true);
    assert.equal(missing.canConfirm, false);
    const said = returnLateFee(preview(), { kind: "waived", reason: " Pluie ", custom: true });
    assert.deepEqual(said.request, { waive: true, reason: "Pluie" });
    assert.equal(said.amount, 0);
  });

  test("due seven days ago or more, the fee is proposed: nothing is sent until the store adds it", () => {
    const proposed = returnLateFee(preview({ suggestedOnly: true }), LATE_FEE_BY_RULE);
    assert.equal(proposed.state, "suggested");
    assert.equal(proposed.request, undefined);
    assert.equal(proposed.canConfirm, true);
    const added = returnLateFee(preview({ suggestedOnly: true }), { kind: "amount", amount: 45 });
    assert.equal(added.state, "charged");
    assert.deepEqual(added.request, { amount: "45.00" });
  });

  test("a late item with no price to follow shows zero, which the store may correct", () => {
    const fee = returnLateFee(preview({ computed: "0.00", suggestedOnly: true }), LATE_FEE_BY_RULE);
    assert.equal(fee.state, "charged");
    assert.equal(fee.amount, 0);
  });
});

test("an offered reason reads in the reader's language, any other as typed", () => {
  assert.equal(lateFeeWaiveReasonOf("goodwill"), "goodwill");
  assert.equal(lateFeeWaiveReasonOf("Rain"), null);
});

const entry = (values: Partial<LateFee["fees"][number]>): LateFee["fees"][number] => ({
  id: "fee",
  returnId: null,
  reservationItemId: null,
  quantity: null,
  dueAt: new Date("2030-06-02T16:00:00Z"),
  returnedAt: new Date("2030-06-03T19:00:00Z"),
  computed: "45.00",
  amount: "45.00",
  suggested: false,
  waivedAt: null,
  waiveReason: null,
  ...values,
});
const lateFee = (values: Partial<LateFee>): LateFee => ({
  ruleSnapshot: { method: "rental_rate", amount: null, graceMinutes: 60, cap: null },
  estimated: null,
  applied: "0.00",
  waived: "0.00",
  fees: [],
  paid: "0.00",
  due: "0.00",
  ...values,
});

describe("where a reservation stands on its late fees", () => {
  test("nothing to show without a fee", () => {
    assert.equal(lateFeeStanding(null), null);
    assert.equal(lateFeeStanding(lateFee({})), null);
  });

  test("owed, paid in part", () => {
    assert.deepEqual(
      lateFeeStanding(
        lateFee({ applied: "45.00", paid: "10.00", due: "35.00", fees: [entry({})] }),
      ),
      { applied: 45, paid: 10, due: 35, suggested: 0, waived: null },
    );
  });

  test("a proposal not added is told apart from a cancelled fee", () => {
    assert.deepEqual(
      lateFeeStanding(lateFee({ fees: [entry({ amount: "0.00", suggested: true })] })),
      {
        applied: 0,
        paid: 0,
        due: 0,
        suggested: 45,
        waived: null,
      },
    );
    const waivedAt = new Date("2030-06-03T19:00:00Z");
    assert.deepEqual(
      lateFeeStanding(
        lateFee({ fees: [entry({ amount: "0.00", waivedAt, waiveReason: "goodwill" })] }),
      ),
      { applied: 0, paid: 0, due: 0, suggested: 0, waived: { reason: "goodwill" } },
    );
  });
});

test("a row an adjusted amount leaves nothing on is no proposal", () => {
  const fees = [entry({ amount: "0.01" }), entry({ id: "other", amount: "0.00" })];
  assert.equal(lateFeeStanding(lateFee({ applied: "0.01", due: "0.01", fees }))?.suggested, 0);
});

describe("the late fee of a partial return undone", () => {
  const first = { id: "ret_1", actionKey: "action", cancelledAt: null };
  const second = { id: "ret_2", actionKey: "action", cancelledAt: null };
  const elsewhere = { id: "ret_3", actionKey: "other", cancelledAt: null };
  /** The lines that come back in part. */
  const LINES: ReadonlySet<string> = new Set(["line"]);

  test("the fee of a line that came with the last return goes with any of them", () => {
    const fees = [entry({ returnId: "ret_3", reservationItemId: "custom" })];
    assert.equal(undoesLateFee(first, [first, elsewhere], fees, LINES), true);
    assert.equal(undoesLateFee(elsewhere, [first, elsewhere], fees, LINES), true);
  });

  test("a line's own fee goes with its return", () => {
    const fees = [entry({ returnId: "ret_1", reservationItemId: "line" })];
    assert.equal(undoesLateFee(first, [first, second], fees, LINES), true);
    assert.equal(undoesLateFee(second, [first, second], fees, LINES), false);
  });

  test("an amount per day stays while another return of its action stands", () => {
    const fees = [entry({ returnId: "ret_1", reservationItemId: null })];
    assert.equal(undoesLateFee(first, [first, second, elsewhere], fees, LINES), false);
    assert.equal(
      undoesLateFee(first, [first, { ...second, cancelledAt: new Date() }, elsewhere], fees, LINES),
      true,
    );
  });

  test("nothing owed, nothing said", () => {
    assert.equal(
      undoesLateFee(first, [first], [entry({ returnId: "ret_1", amount: "0.00" })], LINES),
      false,
    );
    assert.equal(undoesLateFee(first, [first], [], LINES), false);
  });
});
