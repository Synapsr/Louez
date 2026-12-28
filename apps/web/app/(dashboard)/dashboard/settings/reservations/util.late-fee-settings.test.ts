import assert from "node:assert/strict";
import { test } from "node:test";

import {
  lateFeeDailyExample,
  lateFeeGraceChoices,
  lateFeeRuleOf,
  lateFeeSettingsValue,
  type LateFeeSettingsValue,
} from "./util.late-fee-settings";

const DAILY: LateFeeSettingsValue = {
  method: "fixed_per_day",
  amount: 15,
  graceMinutes: 60,
  cap: null,
};

test("a store without late fees starts from an hour of grace and no cap", () => {
  assert.deepEqual(lateFeeSettingsValue(null), {
    method: "off",
    amount: null,
    graceMinutes: 60,
    cap: null,
  });
  assert.equal(lateFeeRuleOf(lateFeeSettingsValue(undefined)), null);
});

test("the form and the rule carry the same figures both ways", () => {
  const rule = {
    method: "fixed_per_day",
    amount: "12.50",
    graceMinutes: 0,
    cap: "100.00",
  } as const;
  assert.deepEqual(lateFeeRuleOf(lateFeeSettingsValue(rule)), rule);
});

test("at the rental rate, the amount typed for a daily one is not sent; an empty or zero cap is none", () => {
  assert.deepEqual(lateFeeRuleOf({ ...DAILY, method: "rental_rate", cap: 0 }), {
    method: "rental_rate",
    amount: null,
    graceMinutes: 60,
    cap: null,
  });
});

test("the grace choices keep one the API set, in order", () => {
  const offered = lateFeeGraceChoices(60);
  assert.deepEqual(
    lateFeeGraceChoices(45),
    [...offered, 45].sort((a, b) => a - b),
  );
  assert.equal(new Set(offered).size, offered.length);
});

test("the example follows the figures: a day and three hours late, less the grace, within the cap", () => {
  assert.deepEqual(lateFeeDailyExample(DAILY), { days: 2, amount: 30 });
  assert.deepEqual(lateFeeDailyExample({ ...DAILY, graceMinutes: 240 }), { days: 1, amount: 15 });
  assert.deepEqual(lateFeeDailyExample({ ...DAILY, cap: 20 }), { days: 2, amount: 20 });
  assert.equal(lateFeeDailyExample({ ...DAILY, amount: null }), null);
});
