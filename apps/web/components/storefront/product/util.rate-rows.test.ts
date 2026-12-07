import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getRateRowUnitPrice } from "./util.rate-rows";

const HOUR = 60;
const HALF_DAY = 240;
const DAY = 1440;
const WEEK = 10080;

describe("getRateRowUnitPrice", () => {
  it("omits the unit price on the base row itself", () => {
    assert.equal(getRateRowUnitPrice(15, HALF_DAY, HALF_DAY), null);
    assert.equal(getRateRowUnitPrice(20, DAY, DAY), null);
  });

  it("never divides a 1-day tier by a sub-daily base period", () => {
    // Base 4h (€15) → 1 day (€20): should not render `€3.33 / 4 hours`.
    assert.equal(getRateRowUnitPrice(20, DAY, HALF_DAY), null);
    // Base 1h (€12) → 1 day (€45): should not render `€1.88 / hour`.
    assert.equal(getRateRowUnitPrice(45, DAY, HOUR), null);
  });

  it("normalizes multi-day and weekly tiers per day when the base is sub-daily", () => {
    const twoDays = getRateRowUnitPrice(39, 2 * DAY, HALF_DAY);
    assert.deepEqual(twoDays, { amount: 19.5, unitPeriodMinutes: DAY });

    const week = getRateRowUnitPrice(119, WEEK, HALF_DAY);
    assert.deepEqual(week, { amount: 17, unitPeriodMinutes: DAY });
  });

  it("keeps hourly unit prices for sub-daily tiers above an hourly base", () => {
    const fourHours = getRateRowUnitPrice(32, HALF_DAY, HOUR);
    assert.deepEqual(fourHours, { amount: 8, unitPeriodMinutes: HOUR });
  });

  it("keeps weekly comparison when the base itself is a week", () => {
    assert.equal(getRateRowUnitPrice(100, WEEK, WEEK), null);
    assert.deepEqual(getRateRowUnitPrice(180, 2 * WEEK, WEEK), {
      amount: 90,
      unitPeriodMinutes: WEEK,
    });
  });
});
