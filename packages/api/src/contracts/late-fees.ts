import type { LateFeeMethod } from "@louez/types";
import { z } from "zod";

import { apiError } from "../platform/errors";
import { resourceLinksSchema } from "./links";

/**
 * Late fees: what a late return costs, by the rule the reservation kept from
 * its creation. Computed when the return is recorded, by
 * `reservations.recordReturn` and `reservations.updateStatus`; changed or
 * cancelled there with `lateFee`, or afterwards by `reservations.updateLateFee`.
 * A fee is owed apart from the rental's total, and nothing collects it by
 * itself. No database here.
 */

const idSchema = z.string().min(1).max(64);

/** Longest reason kept for a fee the store cancelled. */
export const LATE_FEE_REASON_MAX = 255;

/** The reasons the dashboard offers, shown in the reader's language; any other text is shown as typed. */
export const LATE_FEE_WAIVE_REASONS = ["goodwill", "agreed_return", "schedule_error"] as const;

/** A late fee rule, as the store sets it and as each reservation keeps it. */
export const lateFeeRuleView = z.object({
  method: z
    .enum(["rental_rate", "fixed_per_day"] as const satisfies readonly LateFeeMethod[])
    .describe(
      "rental_rate: each late item costs what extending it to that time would have. fixed_per_day: the reservation costs `amount` per day started.",
    ),
  amount: z.string().nullable().describe("Per day started, tax included; null with rental_rate."),
  graceMinutes: z
    .number()
    .int()
    .describe("Time after the due date that is never charged, in minutes."),
  cap: z
    .string()
    .nullable()
    .describe("The most the reservation's late fees may reach, tax included; null for none."),
});

/** What the store asks of a late fee, instead of the amount its rule gives. */
export const lateFeeRequestInput = z.union([
  z.strictObject({
    amount: z
      .string()
      .regex(/^\d{1,8}(?:\.\d{1,2})?$/, "Expected a decimal amount such as 15.00")
      .describe(
        "The amount to charge, tax included, as a decimal string in the reservation's currency. Never above the rule's cap. 0 says no fee was shown, and is refused when there is one: `waive` charges nothing.",
      ),
  }),
  z.strictObject({
    waive: z.literal(true).describe("true cancels the fee: the customer owes nothing for it."),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(LATE_FEE_REASON_MAX)
      .describe(
        `Why, for the store's team: ${LATE_FEE_WAIVE_REASONS.join(", ")}, or the store's own words. The customer never reads it.`,
      ),
  }),
]);
export type LateFeeRequestInput = z.infer<typeof lateFeeRequestInput>;

/** What a return charged, in the answer of the write that recorded it. */
export const lateFeeChargeSchema = z.object({
  outcome: z
    .enum(["none", "applied", "waived", "suggested"])
    .describe(
      "applied: `amount` is owed; waived: the store charged nothing; suggested: the due date is seven days old or more, so the fee is proposed (`computed`) and nothing is owed until the store sets it with reservations.updateLateFee; none: back within the grace period, or the rule gives nothing.",
    ),
  computed: z.string().describe("What the rule gives for this return, tax included."),
  amount: z.string().describe("What this return charges, tax included."),
  currency: z.string(),
});
export type LateFeeCharge = z.infer<typeof lateFeeChargeSchema>;

/** One fee of the reservation, a return undone since left out. */
const lateFeeEntrySchema = z.object({
  id: z.string(),
  returnId: z
    .string()
    .nullable()
    .describe("The partial return it comes from; null for the return of everything left."),
  reservationItemId: z
    .string()
    .nullable()
    .describe("The line back late; null with an amount per day, which covers the whole return."),
  quantity: z.number().int().nullable(),
  dueAt: z.date(),
  returnedAt: z.date(),
  computed: z.string().describe("What the rule gave, tax included."),
  amount: z.string().describe("What is owed for it, tax included."),
  suggested: z
    .boolean()
    .describe("Proposed (`computed`) and not charged: the store has not decided yet."),
  waivedAt: z.date().nullable(),
  waiveReason: z
    .string()
    .nullable()
    .describe("Why the store cancelled it; null without read access to customers."),
});

/** Where a reservation stands on its late fees. */
export const lateFeeSchema = z.object({
  ruleSnapshot: lateFeeRuleView.describe(
    "The rule the reservation was created with: the store's rule today never applies to it.",
  ),
  estimated: z
    .object({
      amount: z.string(),
      lateMinutes: z.number().int().describe("Since the due date, the grace period included."),
      suggestedOnly: z
        .boolean()
        .describe(
          "The due date is seven days old or more: the return records the fee without charging it, unless `lateFee` says an amount.",
        ),
    })
    .nullable()
    .describe(
      "What recording the return of everything still out would charge now; null unless the rental is ongoing and past its grace period.",
    ),
  applied: z
    .string()
    .describe("What its returns charged, tax included: owed apart from the total."),
  waived: z.string().describe("What the rule gave and the store cancelled."),
  fees: z.array(lateFeeEntrySchema),
  paid: z
    .string()
    .nullable()
    .describe("Received for late fees, refunds taken off; null without read access to payments."),
  due: z
    .string()
    .nullable()
    .describe("Still owed for late fees; null without read access to payments."),
});
export type LateFee = z.infer<typeof lateFeeSchema>;

export const updateLateFeeInput = z.object({
  id: idSchema.describe("The reservation's ID."),
  lateFee: lateFeeRequestInput.describe(
    "The new total of the reservation's late fees, or their cancellation.",
  ),
});
export type UpdateLateFeeInput = z.infer<typeof updateLateFeeInput>;

export const updateLateFeeOutput = z.object({
  id: z.string(),
  number: z.string(),
  currency: z.string(),
  previous: z.string().describe("What was owed for late fees before."),
  amount: z.string().describe("What is owed for them now, before what was paid."),
  changed: z.boolean().describe("False when they already were so: nothing was written."),
  links: resourceLinksSchema,
});

/** `reservations.previewLateFee`: what a return being filled in would charge now. */
export const previewLateFeeInput = z.object({
  id: idSchema,
  lines: z
    .array(
      z.object({ reservationItemId: idSchema, quantity: z.number().int().min(0).max(100_000) }),
    )
    .max(100)
    .optional()
    .describe("How many of each line come back; everything still out when left out."),
});

export type PreviewLateFeeInput = z.infer<typeof previewLateFeeInput>;

export const previewLateFeeOutput = z.object({
  currency: z.string(),
  dueAt: z.date(),
  returnedAt: z.date(),
  late: z.boolean(),
  lateMinutes: z.number().int(),
  computed: z.string(),
  maxAmount: z.string().nullable(),
  suggestedOnly: z.boolean(),
  ruleSnapshot: lateFeeRuleView.nullable(),
});
export type LateFeePreview = z.infer<typeof previewLateFeeOutput>;

const NOT_APPLICABLE_SAID = {
  no_rule: "this reservation has no late fee rule: it was created while the store charged none",
  not_late: "nothing comes back past the due date and its grace period",
  no_fee: "none of its returns had a late fee",
  not_returned: "lateFee goes with a return only (status completed)",
  cancelled: "a cancelled reservation owes no late fee",
} as const;

export const lateFeeErrors = {
  notApplicable: (reason: keyof typeof NOT_APPLICABLE_SAID) =>
    apiError("CONFLICT", "LATE_FEE_NOT_APPLICABLE", {
      message: `Nothing was done: ${NOT_APPLICABLE_SAID[reason]}.`,
      i18nKey: "errors.lateFee.notApplicable",
      details: { reason },
    }),
  amountInvalid: (currency: string) =>
    apiError("BAD_REQUEST", "LATE_FEE_AMOUNT_INVALID", {
      message: `Nothing was done: the late fee cannot be written in ${currency}, or has more decimals than it allows.`,
      i18nKey: "errors.invalidAmount",
      details: { currency },
    }),
  reasonRequired: (details: { computed: string; currency: string }) =>
    apiError("CONFLICT", "LATE_FEE_REASON_REQUIRED", {
      message: `Nothing was done: there is a late fee of ${details.computed} ${details.currency} here. Charge an amount, or cancel it with { "waive": true, "reason": "…" }.`,
      i18nKey: "errors.lateFee.reasonRequired",
      details,
    }),
  aboveCap: (details: { maxAmount: string; cap: string | null; currency: string }) =>
    apiError("CONFLICT", "LATE_FEE_ABOVE_CAP", {
      message: `Nothing was done: the late fee can be ${details.maxAmount} ${details.currency} at most here, under the cap of ${details.cap} ${details.currency} the customer was told.`,
      i18nKey: "errors.lateFee.aboveCap",
      details,
    }),
  /** By a new amount, a cancellation or a return undone: the money goes back first. */
  belowPaid: (details: { paid: string; currency: string }) =>
    apiError("CONFLICT", "LATE_FEE_BELOW_PAID", {
      message: `Nothing was done: the customer already paid ${details.paid} ${details.currency} of late fees, and less would be left owed. Refund that payment first (an invoiced one gets its credit note), then lower or cancel the fee, or undo its return.`,
      i18nKey: "errors.lateFee.belowPaid",
      details,
    }),
  reservationArchived: (reservationId: string) =>
    apiError("CONFLICT", "RESERVATION_ARCHIVED", {
      message:
        "Nothing was done: this reservation is archived. Restore it first, then change its late fee.",
      i18nKey: "errors.reservationArchived",
      details: { reservationId },
    }),
} as const;
