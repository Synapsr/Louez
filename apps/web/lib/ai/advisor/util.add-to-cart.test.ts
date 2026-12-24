import assert from "node:assert/strict";
import { test } from "node:test";

import { findCartPeriodConflict, parseAdvisorAddToCartInput } from "./util.add-to-cart";

test("parses a valid input and normalises the dates to strict ISO", () => {
  const result = parseAdvisorAddToCartInput(
    {
      productId: "p1",
      quantity: 2,
      startDate: "2026-09-10T09:00:00+02:00",
      endDate: "2026-09-12T18:00",
    },
    "America/Los_Angeles",
  );

  assert.ok(result.ok);
  assert.equal(result.request.productId, "p1");
  assert.equal(result.request.quantity, 2);
  assert.equal(result.request.startDate, "2026-09-10T07:00:00.000Z");
  // Without an offset, the hour is the store's.
  assert.equal(result.request.endDate, "2026-09-13T01:00:00.000Z");
});

test("rejects a malformed input", () => {
  assert.deepEqual(parseAdvisorAddToCartInput({ productId: "p1", quantity: 0 }, "UTC"), {
    ok: false,
    reason: "invalid_input",
  });
  assert.deepEqual(parseAdvisorAddToCartInput(null, "UTC"), { ok: false, reason: "invalid_input" });
});

test("rejects an unparsable or inverted period", () => {
  assert.deepEqual(
    parseAdvisorAddToCartInput({
      productId: "p1",
      quantity: 1,
      startDate: "tomorrow",
      endDate: "2026-09-12T18:00:00Z",
    }, "UTC"),
    { ok: false, reason: "invalid_dates" },
  );
  assert.deepEqual(
    parseAdvisorAddToCartInput({
      productId: "p1",
      quantity: 1,
      startDate: "2026-09-12T18:00:00Z",
      endDate: "2026-09-10T09:00:00Z",
    }, "UTC"),
    { ok: false, reason: "invalid_dates" },
  );
});

test("an empty cart never conflicts", () => {
  assert.equal(
    findCartPeriodConflict(
      {
        hasItems: false,
        startDate: "2026-09-01T07:00:00.000Z",
        endDate: "2026-09-02T16:00:00.000Z",
      },
      { startDate: "2026-09-10T07:00:00.000Z", endDate: "2026-09-12T16:00:00.000Z" },
    ),
    null,
  );
});

test("the same instant in another offset is not a conflict", () => {
  assert.equal(
    findCartPeriodConflict(
      {
        hasItems: true,
        startDate: "2026-09-10T09:00:00+02:00",
        endDate: "2026-09-12T18:00:00+02:00",
      },
      { startDate: "2026-09-10T07:00:00.000Z", endDate: "2026-09-12T16:00:00.000Z" },
    ),
    null,
  );
});

test("other dates on a non-empty cart return the cart period", () => {
  assert.deepEqual(
    findCartPeriodConflict(
      {
        hasItems: true,
        startDate: "2026-09-10T07:00:00.000Z",
        endDate: "2026-09-12T16:00:00.000Z",
      },
      { startDate: "2026-09-11T07:00:00.000Z", endDate: "2026-09-12T16:00:00.000Z" },
    ),
    { cartStartDate: "2026-09-10T07:00:00.000Z", cartEndDate: "2026-09-12T16:00:00.000Z" },
  );
});
