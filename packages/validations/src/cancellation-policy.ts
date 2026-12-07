import { z } from "zod";

import { DURATION_ROUNDING_MODES, type CancellationPolicy } from "@louez/types";

export const cancellationTierSchema = z.object({
  hoursBeforeStart: z.number().int().min(0).max(8760),
  refundPercent: z.number().int().min(0).max(100),
});

export const cancellationPolicySchema = z.object({
  enabled: z.boolean(),
  freeCancellationHours: z.number().int().min(0).max(8760).nullable(),
  tiers: z.array(cancellationTierSchema).max(6).optional(),
  customNote: z.string().trim().max(500).nullable().optional(),
});

export const DEFAULT_CANCELLATION_POLICY: CancellationPolicy = {
  enabled: false,
  freeCancellationHours: 48,
  tiers: [],
  customNote: null,
};

export const durationRoundingSchema = z.enum(DURATION_ROUNDING_MODES);

export type CancellationTierInput = z.infer<typeof cancellationTierSchema>;
export type CancellationPolicyInput = z.infer<typeof cancellationPolicySchema>;
export type DurationRoundingInput = z.infer<typeof durationRoundingSchema>;
