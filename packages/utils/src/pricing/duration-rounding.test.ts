import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  calculateRateBasedPrice,
  calculateSeasonalAwarePrice,
  normalizeBilledDurationMinutes,
} from "./index";

describe("duration rounding (exact vs ceil_day)", () => {
  test("normalizeBilledDurationMinutes keeps exact duration by default", () => {
    assert.equal(normalizeBilledDurationMinutes(1920, 1440), 1920);
    assert.equal(normalizeBilledDurationMinutes(1920, 1440, "exact"), 1920);
    assert.equal(normalizeBilledDurationMinutes(240, 240, "ceil_day"), 240);
  });

  test("normalizeBilledDurationMinutes rounds mixed multi-day or daily-base durations up to whole days", () => {
    // 1 day 8 hours (1920 min) -> 2 days (2880 min)
    assert.equal(normalizeBilledDurationMinutes(1920, 1440, "ceil_day"), 2880);
    assert.equal(normalizeBilledDurationMinutes(1920, 240, "ceil_day"), 2880);
    // Exact 1 day stays 1 day
    assert.equal(normalizeBilledDurationMinutes(1440, 1440, "ceil_day"), 1440);
    // Sub-daily rental on a daily-base accessory (e.g. 4h on 1 €/day helmet) -> 1 day
    assert.equal(normalizeBilledDurationMinutes(240, 1440, "ceil_day"), 1440);
    // Sub-daily rental on a half-day bike (4h on 4h base) stays 4h
    assert.equal(normalizeBilledDurationMinutes(240, 240, "ceil_day"), 240);
  });

  test("daily accessory at 1 EUR/day bills 2.00 EUR for 1 day 8 hours in ceil_day mode instead of 1.33 EUR", () => {
    const helmet = {
      basePrice: 1,
      basePeriodMinutes: 1440,
      deposit: 0,
      rates: [],
      enforceStrictTiers: false,
    };

    const exact = calculateRateBasedPrice({ ...helmet, durationRounding: "exact" }, 1920, 1);
    const rounded = calculateRateBasedPrice({ ...helmet, durationRounding: "ceil_day" }, 1920, 1);

    assert.equal(exact.subtotal, 1.33);
    assert.equal(rounded.subtotal, 2);
    assert.equal(rounded.durationMinutes, 2880);
  });

  test("tiered bike keeps 4h half-day rate intact and rounds 1d 8h cleanly to the 2-day tier", () => {
    const bike = {
      basePrice: 15,
      basePeriodMinutes: 240,
      deposit: 150,
      rates: [
        { id: "1d", period: 1440, price: 20, displayOrder: 0 },
        { id: "2d", period: 2880, price: 39, displayOrder: 1 },
        { id: "7d", period: 10080, price: 119, displayOrder: 2 },
      ],
      enforceStrictTiers: false,
      durationRounding: "ceil_day" as const,
    };

    // 4 hours stays 15 EUR
    assert.equal(calculateRateBasedPrice(bike, 240, 1).subtotal, 15);
    // 1 day stays 20 EUR
    assert.equal(calculateRateBasedPrice(bike, 1440, 1).subtotal, 20);
    // 1 day 8 hours (1920 min) rounds to 2 full days -> exact 2d tier 39 EUR
    assert.equal(calculateRateBasedPrice(bike, 1920, 1).subtotal, 39);
  });

  test("free returnable accessory (0 EUR) produces clean zero totals without NaN", () => {
    const lock = {
      basePrice: 0,
      basePeriodMinutes: 1440,
      deposit: 0,
      rates: [],
      enforceStrictTiers: false,
      durationRounding: "ceil_day" as const,
    };
    const result = calculateRateBasedPrice(lock, 1920, 2);

    assert.equal(result.subtotal, 0);
    assert.equal(result.originalSubtotal, 0);
    assert.equal(result.savings, 0);
    assert.equal(result.total, 0);
  });

  test("calculateSeasonalAwarePrice honors durationRounding across non-seasonal and seasonal periods", () => {
    const product = {
      timezone: "Europe/Paris",
      basePrice: 1,
      basePeriodMinutes: 1440,
      deposit: 0,
      pricingKind: "duration" as const,
      pricingMode: "day" as const,
      enforceStrictTiers: false,
      durationRounding: "ceil_day" as const,
      tiers: [],
      rates: [],
    };

    const start = new Date("2026-07-10T09:00:00Z");
    const end = new Date("2026-07-11T17:00:00Z"); // 1 day 8 hours

    const nonSeasonal = calculateSeasonalAwarePrice(product, [], start, end, 1);
    assert.equal(nonSeasonal.subtotal, 2);

    const seasonal = calculateSeasonalAwarePrice(
      product,
      [
        {
          id: "summer",
          name: "Summer",
          startDate: "2026-07-01",
          endDate: "2026-08-31",
          basePrice: 2,
          tiers: [],
          rates: [],
        },
      ],
      start,
      end,
      1,
    );
    assert.equal(seasonal.subtotal, 4);
  });
});
