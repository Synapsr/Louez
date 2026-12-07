import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { hasFreeCancellation, resolveFreeCancellationWindow } from "./util.cancellation-policy";

describe("util.cancellation-policy", () => {
  test("returns null when policy is absent or disabled", () => {
    assert.equal(resolveFreeCancellationWindow(undefined), null);
    assert.equal(
      resolveFreeCancellationWindow({ enabled: false, freeCancellationHours: 48 }),
      null,
    );
    assert.equal(hasFreeCancellation({ enabled: false, freeCancellationHours: 48 }), false);
  });

  test("formats 24h and 48h in hours, and 72h+ multiples of 24h in days", () => {
    assert.deepEqual(resolveFreeCancellationWindow({ enabled: true, freeCancellationHours: 24 }), {
      kind: "hours",
      count: 24,
    });
    assert.deepEqual(resolveFreeCancellationWindow({ enabled: true, freeCancellationHours: 48 }), {
      kind: "hours",
      count: 48,
    });
    assert.deepEqual(resolveFreeCancellationWindow({ enabled: true, freeCancellationHours: 360 }), {
      kind: "days",
      count: 15,
    });
    assert.deepEqual(resolveFreeCancellationWindow({ enabled: true, freeCancellationHours: 0 }), {
      kind: "anytime",
    });
  });

  test("derives free cancellation window from 100% refund tiers when freeCancellationHours is null", () => {
    assert.deepEqual(
      resolveFreeCancellationWindow({
        enabled: true,
        freeCancellationHours: null,
        tiers: [
          { hoursBeforeStart: 360, refundPercent: 100 },
          { hoursBeforeStart: 168, refundPercent: 100 },
          { hoursBeforeStart: 48, refundPercent: 50 },
        ],
      }),
      { kind: "days", count: 7 },
    );
  });
});
