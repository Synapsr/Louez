import assert from "node:assert/strict";
import { test } from "node:test";

import { getTrackedStock } from "./util.product-stock";

const NOW = new Date("2026-11-20T10:00:00Z");
const downtime = (startsAt: string) => ({
  id: "d",
  reason: "repair" as const,
  startsAt: new Date(startsAt),
  endsAt: null,
  note: null,
});

test("counts every active unit when none is out of service", () => {
  assert.deepEqual(
    getTrackedStock(
      [
        { lifecycleStatus: "active", currentDowntime: null },
        { lifecycleStatus: "active", currentDowntime: null },
      ],
      NOW,
    ),
    { inService: 2, total: 2 },
  );
});

test("a downtime under way takes its unit out of service", () => {
  assert.deepEqual(
    getTrackedStock(
      [
        { lifecycleStatus: "active", currentDowntime: downtime("2026-11-19T09:00:00Z") },
        { lifecycleStatus: "active", currentDowntime: null },
      ],
      NOW,
    ),
    { inService: 1, total: 2 },
  );
});

test("a downtime that starts later leaves its unit in service", () => {
  assert.deepEqual(
    getTrackedStock(
      [{ lifecycleStatus: "active", currentDowntime: downtime("2026-12-01T09:00:00Z") }],
      NOW,
    ),
    { inService: 1, total: 1 },
  );
});

test("retired units leave the fleet", () => {
  assert.deepEqual(
    getTrackedStock(
      [
        { lifecycleStatus: "retired", currentDowntime: null },
        { lifecycleStatus: "active", currentDowntime: null },
      ],
      NOW,
    ),
    { inService: 1, total: 1 },
  );
});
