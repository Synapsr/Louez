import { z } from "zod";

import { DEFAULT_PICKUP_DAY_UNBILLED_CUTOFF } from "@louez/types";

/** A time of day, "HH:MM" on 24 hours, from 00:00 to 23:59. */
export const PICKUP_CUTOFF_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const pickupCutoffTimeSchema = z
  .string()
  .regex(PICKUP_CUTOFF_TIME_PATTERN, "Expected a time HH:MM, from 00:00 to 23:59");

/**
 * Unbilled evening pickup, as a store sets it (`StoreSettings.pickupDayUnbilled`):
 * a pickup at or after `cutoffTime` does not bill the pickup day.
 */
export const pickupDayUnbilledRuleSchema = z.object({
  enabled: z.boolean(),
  cutoffTime: pickupCutoffTimeSchema.default(DEFAULT_PICKUP_DAY_UNBILLED_CUTOFF),
});

export type PickupDayUnbilledRuleInput = z.infer<typeof pickupDayUnbilledRuleSchema>;
