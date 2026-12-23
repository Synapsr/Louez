import { z } from "zod";

import { DEFAULT_LATE_FEE_GRACE_MINUTES, LATE_FEE_METHODS } from "@louez/types";

/** The longest grace period a late fee rule takes: a day. */
export const LATE_FEE_GRACE_MAX_MINUTES = 1440;

/** An amount above zero as its column holds it: at most 8 digits before the point and 2 after. */
export const LATE_FEE_AMOUNT_PATTERN = /^\d{1,8}(?:\.\d{1,2})?$/;

export const lateFeeAmountSchema = z
  .string()
  .regex(LATE_FEE_AMOUNT_PATTERN, "Expected a decimal amount such as 15.00")
  .refine((value) => Number(value) > 0, "Expected an amount above zero");

/** Late fees, as a store sets them (`StoreSettings.lateFees`). */
export const lateFeeRuleSchema = z
  .object({
    method: z.enum(LATE_FEE_METHODS),
    amount: lateFeeAmountSchema.nullable().default(null),
    graceMinutes: z
      .number()
      .int()
      .min(0)
      .max(LATE_FEE_GRACE_MAX_MINUTES)
      .default(DEFAULT_LATE_FEE_GRACE_MINUTES),
    cap: lateFeeAmountSchema.nullable().default(null),
  })
  .superRefine((rule, ctx) => {
    if (rule.method === "daily_amount" && rule.amount === null) {
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: "daily_amount needs an amount per day",
      });
    }
    if (rule.method === "rental_rate" && rule.amount !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: "rental_rate takes no amount: the rental's own prices are charged",
      });
    }
  });

export type LateFeeRuleInput = z.infer<typeof lateFeeRuleSchema>;
