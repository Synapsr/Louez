import assert from "node:assert/strict";
import test from "node:test";

import { canConfirmPlanChange, planChangePreviewView } from "./util.plan-change-preview";

// The plan change dialog shows what Stripe's preview answers, and the owner confirms only
// once it has answered.

test("the dialog loads until the preview answers, and shows each answer", () => {
  const at = new Date("2026-11-28T10:00:00Z");
  const cases = [
    [{ data: undefined, error: null }, { status: "loading" }],
    [
      { data: { kind: "now", amountDue: 4900, currency: "eur" }, error: null },
      { status: "now", amountDue: 4900, currency: "eur" },
    ],
    [
      { data: { kind: "at_period_end", at }, error: null },
      { status: "at_period_end", at },
    ],
    [{ data: { kind: "checkout" }, error: null }, { status: "checkout" }],
  ] as const;
  for (const [query, view] of cases) assert.deepEqual(planChangePreviewView(query), view);
});

test("a preview that failed shows its error", () => {
  const error = new Error("refused");
  assert.deepEqual(planChangePreviewView({ data: undefined, error }), { status: "error", error });
});

test("the change is confirmed only once the dialog says what it does", () => {
  assert.equal(canConfirmPlanChange({ status: "loading" }), false);
  assert.equal(canConfirmPlanChange({ status: "error", error: "errors.generic" }), false);
  assert.equal(canConfirmPlanChange({ status: "now", amountDue: 0, currency: "eur" }), true);
  assert.equal(canConfirmPlanChange({ status: "at_period_end", at: new Date() }), true);
  assert.equal(canConfirmPlanChange({ status: "checkout" }), true);
});
