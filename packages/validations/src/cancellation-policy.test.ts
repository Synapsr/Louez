import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { businessHoursSchema, defaultBusinessHours } from "./business-hours";
import { cancellationPolicySchema, durationRoundingSchema } from "./cancellation-policy";

describe("cancellationPolicySchema and durationRoundingSchema", () => {
  test("accepts valid cancellation policy with free window and optional tiers", () => {
    const parsed = cancellationPolicySchema.safeParse({
      enabled: true,
      freeCancellationHours: 360,
      tiers: [
        { hoursBeforeStart: 360, refundPercent: 100 },
        { hoursBeforeStart: 48, refundPercent: 50 },
      ],
      customNote: "Remboursement intégral jusqu'à 15 jours avant le départ.",
    });
    assert.equal(parsed.success, true);
  });

  test("rejects out-of-range refund percentages or negative hours", () => {
    assert.equal(
      cancellationPolicySchema.safeParse({
        enabled: true,
        freeCancellationHours: -1,
      }).success,
      false,
    );
    assert.equal(
      cancellationPolicySchema.safeParse({
        enabled: true,
        freeCancellationHours: 24,
        tiers: [{ hoursBeforeStart: 24, refundPercent: 150 }],
      }).success,
      false,
    );
  });

  test("validates durationRounding modes", () => {
    assert.equal(durationRoundingSchema.safeParse("exact").success, true);
    assert.equal(durationRoundingSchema.safeParse("ceil_day").success, true);
    assert.equal(durationRoundingSchema.safeParse("round_hour").success, false);
  });

  test("validates seasonalSchedules on businessHoursSchema", () => {
    const valid = businessHoursSchema.safeParse({
      ...defaultBusinessHours,
      seasonalSchedules: [
        {
          id: "summer-2026",
          name: "Été",
          startDate: "2026-07-01",
          endDate: "2026-08-31",
          schedule: defaultBusinessHours.schedule,
        },
      ],
    });
    assert.equal(valid.success, true);

    const invertedDates = businessHoursSchema.safeParse({
      ...defaultBusinessHours,
      seasonalSchedules: [
        {
          id: "bad",
          name: "Invalide",
          startDate: "2026-09-01",
          endDate: "2026-07-01",
          schedule: defaultBusinessHours.schedule,
        },
      ],
    });
    assert.equal(invertedDates.success, false);
  });
});
