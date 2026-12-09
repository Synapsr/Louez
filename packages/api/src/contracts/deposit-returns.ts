import { z } from "zod";

import { apiError } from "../platform/errors";
import { resourceLinksSchema } from "./links";

/**
 * The follow-up of a deposit's return: once a rental is returned, by when the
 * store gives back the deposit it collected (its deadline, in calendar days,
 * an optional store setting), and what is left to give back. Read from the
 * reservation's payments (services/deposit-returns.ts); it records nothing and
 * moves no money. No database here.
 */

/** The longest deadline a store may set, in days. */
export const DEPOSIT_RETURN_DEADLINE_DAYS_MAX = 365;

export const OVERDUE_DEPOSIT_RETURNS_PAGE_DEFAULT = 50;
export const OVERDUE_DEPOSIT_RETURNS_PAGE_MAX = 100;

/** A decimal string with two decimals, in `currency`. */
const amountSchema = z.string();

export const DEPOSIT_RETURN_STATUSES = ["due", "overdue", "settled"] as const;
export type DepositReturnStatus = (typeof DEPOSIT_RETURN_STATUSES)[number];

export const depositReturnFollowUpSchema = z.object({
  status: z
    .enum(DEPOSIT_RETURN_STATUSES)
    .describe(
      "`due`: something is left to give back, before `dueAt`. `overdue`: something is left to give back past `dueAt`. `settled`: nothing is left to give back.",
    ),
  currency: z.string().describe("The reservation's currency, of every amount here."),
  heldOnCard: amountSchema.describe(
    "A card authorization (Stripe hold) still held and not captured: no money was taken, so none of it is to give back; it is released, not returned.",
  ),
  collected: amountSchema.describe(
    "Money taken for the deposit: received by hand (cash, transfer, card terminal, check or other) and captured from a card hold, before anything was given back.",
  ),
  retained: amountSchema.describe(
    "Kept by the store: what it captured from a card hold, and the damages recorded on the reservation, taken from the deposit received by hand up to its amount.",
  ),
  returned: amountSchema.describe(
    "Given back to the customer: the deposit returns recorded by hand and the refunds of a captured deposit.",
  ),
  remaining: amountSchema.describe(
    "Still to give back: the deposit received by hand, less what was given back and the damages taken from it.",
  ),
  returnedAt: z.date().describe("When the rental was marked returned."),
  dueAt: z.date().describe("returnedAt plus deadlineDays, in calendar days."),
  daysOverdue: z
    .number()
    .int()
    .describe("Days past dueAt, a day begun counting as one; 0 unless the status is overdue."),
  deadlineDays: z.number().int().describe("The store's deadline, in calendar days after a return."),
});
export type DepositReturnFollowUp = z.infer<typeof depositReturnFollowUpSchema>;

// --- List ---------------------------------------------------------------------

export const listOverdueDepositReturnsInput = z.object({
  cursor: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe("The nextCursor of the previous page. Leave it out for the first page."),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(OVERDUE_DEPOSIT_RETURNS_PAGE_MAX)
    .optional()
    .describe(
      `Reservations per page (default ${OVERDUE_DEPOSIT_RETURNS_PAGE_DEFAULT}, at most ${OVERDUE_DEPOSIT_RETURNS_PAGE_MAX}).`,
    ),
});
export type ListOverdueDepositReturnsInput = z.infer<typeof listOverdueDepositReturnsInput>;

export const overdueDepositReturnSchema = z.object({
  reservation: z.object({
    id: z.string(),
    number: z.string(),
    startDate: z.date(),
    endDate: z.date(),
    customerName: z.string().nullable().describe("Null without read access to customers."),
    /** Its page in the dashboard: the URL to give the user. */
    links: resourceLinksSchema,
  }),
  depositReturn: depositReturnFollowUpSchema,
});

export const listOverdueDepositReturnsOutput = z.object({
  deadlineDays: z
    .number()
    .int()
    .nullable()
    .describe(
      "The store's deadline, in calendar days after a return; null when the store keeps none, and then no deposit return is followed.",
    ),
  items: z.array(overdueDepositReturnSchema),
  /** Null on the last page. */
  nextCursor: z.string().nullable(),
});

export const depositReturnErrors = {
  invalidCursor: () =>
    apiError("BAD_REQUEST", "INVALID_CURSOR", {
      message: "This cursor is not one this list returned. Start again without a cursor.",
      i18nKey: "errors.invalidData",
    }),
} as const;
