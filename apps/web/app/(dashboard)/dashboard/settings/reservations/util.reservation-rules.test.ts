import assert from "node:assert/strict";
import { test } from "node:test";

import { buildReservationRulesUpdate } from "./util.reservation-rules";
import type { LateFeeSettingsValue } from "./util.late-fee-settings";

const OFF: LateFeeSettingsValue = { method: "off", amount: null, graceMinutes: 60, cap: null };
const DAILY = { method: "fixed_per_day", amount: "15.00", graceMinutes: 60, cap: null } as const;

const values = {
  advanceNoticeMinutes: 60,
  depositReturnDeadlineDays: 14 as number | null,
  lateFees: OFF,
};
const saved = { depositReturnDeadlineDays: 14 as number | null, lateFees: null };

test("an unchanged deposit return deadline is not sent, so a save of another rule keeps the stored one", () => {
  assert.deepEqual(buildReservationRulesUpdate(values, saved), { advanceNoticeMinutes: 60 });
  assert.deepEqual(
    buildReservationRulesUpdate(
      { ...values, depositReturnDeadlineDays: null },
      { ...saved, depositReturnDeadlineDays: null },
    ),
    { advanceNoticeMinutes: 60 },
  );
});

test("a deadline set, changed or turned off is sent", () => {
  const sent = { advanceNoticeMinutes: 60, depositReturnDeadlineDays: 14 };
  assert.deepEqual(
    buildReservationRulesUpdate(values, { ...saved, depositReturnDeadlineDays: null }),
    sent,
  );
  assert.deepEqual(
    buildReservationRulesUpdate(values, { ...saved, depositReturnDeadlineDays: 30 }),
    sent,
  );
  assert.deepEqual(
    buildReservationRulesUpdate({ ...values, depositReturnDeadlineDays: null }, saved),
    { advanceNoticeMinutes: 60, depositReturnDeadlineDays: null },
  );
});

test("the late fees go only when they change, a figure typed then switched off included", () => {
  const daily: LateFeeSettingsValue = { ...OFF, method: "fixed_per_day", amount: 15 };
  assert.deepEqual(buildReservationRulesUpdate({ ...values, lateFees: daily }, saved), {
    advanceNoticeMinutes: 60,
    lateFees: DAILY,
  });
  assert.deepEqual(
    buildReservationRulesUpdate({ ...values, lateFees: daily }, { ...saved, lateFees: DAILY }),
    { advanceNoticeMinutes: 60 },
  );
  assert.deepEqual(
    buildReservationRulesUpdate(
      { ...values, lateFees: { ...daily, method: "off" } },
      { ...saved, lateFees: DAILY },
    ),
    { advanceNoticeMinutes: 60, lateFees: null },
  );
  // Never turned on: what was typed meanwhile is no rule.
  assert.deepEqual(
    buildReservationRulesUpdate({ ...values, lateFees: { ...OFF, cap: 100 } }, saved),
    { advanceNoticeMinutes: 60 },
  );
});
