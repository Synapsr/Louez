import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { LATE_FEE_METHODS } from "@louez/types";

import { lateFeeRuleSchema } from "./late-fees";

describe("lateFeeRuleSchema", () => {
  test("starts with an hour of grace and no cap", () => {
    assert.deepEqual(lateFeeRuleSchema.parse({ method: "rental_rate" }), {
      method: "rental_rate",
      amount: null,
      graceMinutes: 60,
      cap: null,
    });
  });

  test("its methods are rental_rate and fixed_per_day, the contract of the settings, the API and the agents", () => {
    assert.deepEqual([...LATE_FEE_METHODS], ["rental_rate", "fixed_per_day"]);
    const rule = { method: "fixed_per_day", amount: "15.00", graceMinutes: 30, cap: "60.00" };
    assert.deepEqual(lateFeeRuleSchema.parse(rule), rule);
    for (const method of ["daily_amount", "per_day", ""]) {
      assert.equal(lateFeeRuleSchema.safeParse({ ...rule, method }).success, false, method);
    }
  });

  test("fixed_per_day needs an amount, rental_rate takes none", () => {
    assert.equal(lateFeeRuleSchema.safeParse({ method: "fixed_per_day" }).success, false);
    assert.equal(
      lateFeeRuleSchema.safeParse({ method: "fixed_per_day", amount: "15.00" }).success,
      true,
    );
    assert.equal(
      lateFeeRuleSchema.safeParse({ method: "rental_rate", amount: "15.00" }).success,
      false,
    );
  });

  test("refuses an amount or a cap that is not a plain decimal above zero", () => {
    for (const value of ["0", "0.00", "-5", "1e2", "15.001", " 15", "123456789", ""]) {
      const rule = { method: "fixed_per_day", amount: "15.00" } as const;
      assert.equal(lateFeeRuleSchema.safeParse({ ...rule, amount: value }).success, false, value);
      assert.equal(lateFeeRuleSchema.safeParse({ ...rule, cap: value }).success, false, value);
    }
  });

  test("takes a grace period of a day at most, in whole minutes", () => {
    for (const [graceMinutes, success] of [
      [0, true],
      [1440, true],
      [1441, false],
      [-1, false],
      [30.5, false],
    ] as const) {
      assert.equal(
        lateFeeRuleSchema.safeParse({ method: "rental_rate", graceMinutes }).success,
        success,
        String(graceMinutes),
      );
    }
  });
});
