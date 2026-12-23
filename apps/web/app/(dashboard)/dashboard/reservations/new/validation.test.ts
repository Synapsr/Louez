import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createManualReservationSchema } from "./validation";

const schema = createManualReservationSchema((key) => key);
const base = { customerId: "c1", internalNotes: "", pickupDayUnbilled: null };
const at = (iso: string) => new Date(iso);

const endDateMessages = (value: Record<string, unknown>) => {
  const result = schema.safeParse({ ...base, ...value });
  return result.success
    ? []
    : result.error.issues.filter((issue) => issue.path[0] === "endDate").map((i) => i.message);
};

describe("the manual reservation's period", () => {
  test("an end after the start is valid", () => {
    assert.deepEqual(
      endDateMessages({
        startDate: at("2026-12-22T10:00:00Z"),
        endDate: at("2026-12-23T10:00:00Z"),
      }),
      [],
    );
  });

  test("an end equal to the start is refused: the end must be after the start", () => {
    const same = at("2026-12-22T10:00:00Z");
    assert.deepEqual(endDateMessages({ startDate: same, endDate: new Date(same) }), ["dateRange"]);
  });

  test("an end before the start is refused with the same words", () => {
    assert.deepEqual(
      endDateMessages({
        startDate: at("2026-12-22T10:00:00Z"),
        endDate: at("2026-12-21T10:00:00Z"),
      }),
      ["dateRange"],
    );
  });
});
