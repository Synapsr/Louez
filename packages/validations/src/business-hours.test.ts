import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { closurePeriodSchema } from "./business-hours";

const closure = {
  id: "c",
  name: "Winter break",
  startDate: "2026-12-20",
  endDate: "2027-01-15",
};

describe("closurePeriodSchema", () => {
  test("a continuous closure may end at an earlier hour on a later day", () => {
    const result = closurePeriodSchema.safeParse({
      ...closure,
      startTime: "21:00",
      endTime: "07:00",
      timeMode: "continuous",
    });
    assert.equal(result.success, true);
  });

  test("a continuous closure must end after it starts", () => {
    const sameDay = { ...closure, endDate: closure.startDate, timeMode: "continuous" };
    assert.equal(
      closurePeriodSchema.safeParse({ ...sameDay, startTime: "21:00", endTime: "07:00" }).success,
      false,
    );
    assert.equal(
      closurePeriodSchema.safeParse({ ...sameDay, startTime: "07:00", endTime: "21:00" }).success,
      true,
    );
  });

  test("daily hours, and hours without a mode, must end after they start", () => {
    for (const timeMode of ["daily", undefined]) {
      assert.equal(
        closurePeriodSchema.safeParse({
          ...closure,
          startTime: "21:00",
          endTime: "07:00",
          timeMode,
        }).success,
        false,
      );
      assert.equal(
        closurePeriodSchema.safeParse({
          ...closure,
          startTime: "12:00",
          endTime: "14:00",
          timeMode,
        }).success,
        true,
      );
    }
  });

  test("a mode needs both hours", () => {
    assert.equal(closurePeriodSchema.safeParse({ ...closure, timeMode: "daily" }).success, false);
    assert.equal(closurePeriodSchema.safeParse(closure).success, true);
  });
});

describe("closure dates", () => {
  test("a date that does not exist is refused, not read as another day", () => {
    assert.equal(
      closurePeriodSchema.safeParse({ ...closure, startDate: "2026-02-31", endDate: "2026-03-05" })
        .success,
      false,
    );
  });
});
