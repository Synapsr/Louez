import assert from "node:assert/strict";
import { test } from "node:test";

import { buildReservationRulesUpdate } from "./util.reservation-rules";

const values = { advanceNoticeMinutes: 60, depositReturnDeadlineDays: 14 as number | null };

test("an unchanged deposit return deadline is not sent, so a save of another rule keeps the stored one", () => {
  assert.deepEqual(buildReservationRulesUpdate(values, 14), { advanceNoticeMinutes: 60 });
  assert.deepEqual(
    buildReservationRulesUpdate({ ...values, depositReturnDeadlineDays: null }, null),
    { advanceNoticeMinutes: 60 },
  );
});

test("a deadline set, changed or turned off is sent", () => {
  assert.deepEqual(buildReservationRulesUpdate(values, null), values);
  assert.deepEqual(buildReservationRulesUpdate(values, 30), values);
  assert.deepEqual(
    buildReservationRulesUpdate({ ...values, depositReturnDeadlineDays: null }, 14),
    {
      advanceNoticeMinutes: 60,
      depositReturnDeadlineDays: null,
    },
  );
});
