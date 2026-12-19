import assert from "node:assert/strict";
import { test } from "node:test";

import type { CapacityShortfall } from "@louez/api/contracts/reservations";

import { acceptStockDecision } from "./util.accept-stock";

const short = (productId: string): CapacityShortfall => ({
  productId,
  productName: productId,
  combinationKey: null,
  requested: 3,
  available: 1,
});

const preview = (patch: {
  capacity?: CapacityShortfall[];
  buffer?: CapacityShortfall[];
  conflicts?: number;
}) => ({
  unitConflicts: Array.from({ length: patch.conflicts ?? 0 }, () => ({})) as never[],
  capacityShortfalls: patch.capacity ?? [],
  bufferOnlyShortfalls: patch.buffer ?? [],
});

test("a stock still short always asks in the overbooking dialog, never books over it at once", () => {
  const decision = acceptStockDecision(preview({ capacity: [short("bike")] }));
  assert.equal(decision.kind, "review");
  assert.deepEqual(decision.kind === "review" && decision.refusal, {
    kind: "capacity",
    shortfalls: [short("bike")],
  });
});

test("the turnover buffer is asked about first, as the server refuses on it first", () => {
  const decision = acceptStockDecision(
    preview({ capacity: [short("bike")], buffer: [short("helmet")] }),
  );
  assert.equal(decision.kind === "review" && decision.refusal.kind, "buffer");
});

test("a stock that freed up, no reading or held units accept plainly (the server answers)", () => {
  assert.equal(acceptStockDecision(preview({})).kind, "accept");
  assert.equal(acceptStockDecision(undefined).kind, "accept");
  assert.equal(
    acceptStockDecision(preview({ capacity: [short("bike")], conflicts: 1 })).kind,
    "accept",
  );
});
