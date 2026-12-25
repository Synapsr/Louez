import { z } from "zod";

import { apiError } from "../platform/errors";
import { resourceLinksSchema } from "./links";

/**
 * The refund of a payment taken online, back to the means that paid it, through Stripe
 * (`refund_payment`, `get_refund`; services/stripe-refunds.ts). One refund is one
 * durable operation; its outcome can always be read.
 */

export const STRIPE_REFUND_REASONS = ["requested_by_customer", "duplicate"] as const;

export const refundPaymentInput = z
  .object({
    paymentId: z.string().describe("The ID of the payment taken online to refund"),
    amount: z
      .string()
      .describe(
        'Amount to give back, in the payment\'s own currency, with at most its decimals (e.g. "45.00"; whole units in yen)',
      ),
    reason: z
      .enum(STRIPE_REFUND_REASONS)
      .optional()
      .describe("Why it is refunded, as Stripe records it (default requested_by_customer)"),
    notes: z.string().max(1000).optional().describe("Optional notes, kept on the refund"),
    confirmRepeat: z
      .boolean()
      .optional()
      .describe(
        "From the dashboard: confirms a refund of the same amount as one made on this payment in the last 10 minutes (REFUND_REPEAT_UNCONFIRMED). An API key's or an agent's refund is approved by a person instead, and ignores it",
      ),
  })
  .strict();
export type RefundPaymentInput = z.infer<typeof refundPaymentInput>;

/** How long after a refund of a payment the same amount again asks the person to confirm it. */
export const REFUND_REPEAT_WINDOW_MINUTES = 10;

/** A refund of the same amount made on the payment within the window, as the refusal names it. */
export interface RecentRefund {
  /** When it was asked (ISO 8601). */
  refundedAt: string;
  /** Who refunded it, by their name or e-mail; null when no person is known. */
  by: string | null;
  amount: string;
  currency: string;
}

export const getRefundInput = z
  .object({
    paymentId: z.string().describe("The ID of the payment refunded"),
    refundId: z.string().describe("The refund's ID (`refund.id`), as the refund's answer gave it"),
  })
  .strict();
export type GetRefundInput = z.infer<typeof getRefundInput>;

export const previewRefundInput = z
  .object({ paymentId: z.string().describe("The ID of the payment taken online to refund") })
  .strict();
export type PreviewRefundInput = z.infer<typeof previewRefundInput>;

/** What a payment taken online could give back now: what a person sees before refunding it. */
export const previewRefundOutput = z.object({
  paymentId: z.string(),
  reservationId: z.string(),
  number: z.string().describe("The reservation's number."),
  type: z
    .string()
    .describe("The payment's type: rental, damage, adjustment, late_fee or deposit_capture."),
  paidAt: z.string().describe("When it was paid (ISO 8601)."),
  currency: z.string().describe("The payment's own currency, upper case: the refund's."),
  paid: z.string().describe("What the payment took, before any refund."),
  refunded: z.string().describe("What was already given back, as Stripe and Louez count it."),
  inFlight: z.string().describe("What refunds still being sent hold back."),
  refundable: z.string().describe("What can still be refunded now."),
  card: z
    .object({ brand: z.string(), last4: z.string() })
    .nullable()
    .describe("The card that paid, when Stripe states it."),
  creditNote: z
    .boolean()
    .describe(
      "Whether the refund gets a credit note: the store issues invoices and the payment has one.",
    ),
  stripeBalance: z
    .object({
      available: z
        .string()
        .nullable()
        .describe(
          "What the store's Stripe balance holds available in the payment's currency, with its decimals: 0 when it holds none in that currency, negative when the account already owes Stripe; null when Stripe did not tell it. On an account whose negative balance the platform would advance, what it still covers: less the refunds Louez is still sending from that account in that currency, whichever payment they refund.",
        ),
      platformAdvancesNegativeBalance: z
        .boolean()
        .describe(
          "Whether the platform would advance the account's negative balance (Express and Custom accounts, and any account whose losses the platform carries). True: a refund past the available balance is refused (REFUND_EXCEEDS_AVAILABLE_BALANCE), and so is one whose balance Stripe does not tell (REFUND_BALANCE_UNAVAILABLE). False: Stripe recovers a negative balance from the store directly, and a refund is never refused for it.",
        ),
      withheld: z
        .boolean()
        .describe(
          "Whether the balance is withheld: the account is shared with another store whose settings the caller does not manage, and its balance is the whole account's. `available` is then null; the refund is still checked against it.",
        ),
    })
    .nullable()
    .describe(
      "The store's Stripe account and balance, read when the dialog opens; null when Stripe did not tell which account it is. The refund reads them again before anything is asked.",
    ),
});
export type PreviewRefundOutput = z.infer<typeof previewRefundOutput>;

export const STRIPE_REFUND_STATUSES = ["pending", "succeeded", "failed"] as const;
export type StripeRefundStatus = (typeof STRIPE_REFUND_STATUSES)[number];

export const refundPaymentOutput = z.object({
  refund: z.object({
    id: z.string().describe("The refund's ID, to read the refund again by."),
    status: z
      .enum(STRIPE_REFUND_STATUSES)
      .describe(
        "`pending`: Stripe has not given the final outcome; the customer has not received the money yet (see `detail`). `succeeded`: Stripe states the refund succeeded. `failed`: Stripe made none, or its refund failed (see `failure`).",
      ),
    detail: z
      .enum(["sending", "awaiting_provider", "processing"])
      .nullable()
      .describe(
        "While pending: `sending` while Louez may still send it to Stripe, `awaiting_provider` once only Stripe's own account of the charge settles it, `processing` once Stripe has issued the refund and the bank is processing it: it is recorded among the reservation's payments and comes off what the payment can give back, the customer has not received it yet, and it may still fail. Null otherwise.",
      ),
    amount: z.string().describe("The amount given back, in the payment's currency."),
    currency: z.string(),
    reason: z.string(),
    createdAt: z.string().describe("When it was asked (ISO 8601)."),
    stripeRefundId: z.string().nullable(),
    refundPaymentId: z
      .string()
      .nullable()
      .describe(
        "The refund's own payment row, once Stripe made the refund, processing or not. Kept when the refund failed afterwards (the row is then failed).",
      ),
    failure: z
      .object({ code: z.string(), message: z.string().nullable() })
      .nullable()
      .describe("Why Stripe made no refund, when failed."),
    creditNote: z.object({
      status: z
        .enum(["issued", "pending", "not_applicable"])
        .describe(
          "`issued` with its number; `pending` while owed (Louez issues it, retrying on its own); `not_applicable` when there is none to issue.",
        ),
      number: z.string().nullable(),
      needsCorrection: z
        .boolean()
        .describe(
          "True when the refund failed after its credit note was issued: the note stands (Louez issues no document that cancels one) and the store corrects it in its accounting; its inbox shows it.",
        ),
    }),
  }),
  paymentId: z.string(),
  reservationId: z.string(),
  number: z.string().describe("The reservation's number."),
  links: resourceLinksSchema
    .optional()
    .describe(
      "The reservation's dashboard page, to give the user; absent when the caller may not read reservations.",
    ),
});
export type RefundPaymentOutput = z.infer<typeof refundPaymentOutput>;

/** What is left to refund, in the payment's currency, as decimal strings. */
export interface OnlineRefundBalance {
  paid: string;
  refunded: string;
  inFlight: string;
  refundable: string;
  currency: string;
}

/** A refund past what the store's Stripe balance covers, in the payment's currency, as decimal strings. */
export interface StripeBalanceShortfall {
  /**
   * What the balance still covers: what Stripe states available, less the refunds Louez is
   * still sending from the account in that currency; 0 or negative when it covers nothing.
   * Null when withheld: the account is shared with another store whose settings the caller
   * does not manage, and its balance is the whole account's.
   */
  available: string | null;
  /** The amount refused. */
  requested: string;
  currency: string;
}

export const stripeRefundErrors = {
  paymentNotFound: (paymentId: string) =>
    apiError("NOT_FOUND", "PAYMENT_NOT_FOUND", {
      message: `Payment ${paymentId} not found.`,
      details: { paymentId },
    }),
  refundNotFound: (refundId: string) =>
    apiError("NOT_FOUND", "REFUND_NOT_FOUND", {
      message: `Refund ${refundId} not found on this payment. A refund made outside Louez (in Stripe's own dashboard) has no refund here: it shows among the reservation's payments.`,
      details: { refundId },
    }),
  amountInvalid: () =>
    apiError("BAD_REQUEST", "REFUND_AMOUNT_INVALID", {
      message:
        'Amount must be a plain decimal above zero, in the payment\'s currency, with no more decimals than it has (such as "45.00", or "4500" in yen).',
      i18nKey: "errors.invalidAmount",
    }),
  currencyNotSupported: (currency: string) =>
    apiError("CONFLICT", "REFUND_CURRENCY_NOT_SUPPORTED", {
      message: `This payment is in ${currency}, a three-decimal currency Louez's billing does not count: it cannot be refunded through Louez.`,
      details: { currency },
    }),
  takenByHand: () =>
    apiError("CONFLICT", "REFUND_PAYMENT_TAKEN_BY_HAND", {
      message:
        "This payment was taken by hand, not online: nothing goes back through Stripe. Record the refund the store gave instead.",
    }),
  notRefundable: (reason: string) =>
    apiError("CONFLICT", "PAYMENT_NOT_REFUNDABLE", {
      message:
        reason === "deposit_hold"
          ? "A deposit hold took no money: refund the capture of it instead."
          : reason === "refund_row"
            ? "This payment is itself a refund: refund the payment it gives back."
            : reason === "failed"
              ? "This payment failed: there is nothing to refund."
              : "This payment cannot be refunded online.",
      details: { reason },
    }),
  notSettled: () =>
    apiError("CONFLICT", "PAYMENT_NOT_SETTLED", {
      message: "This payment is not settled at Stripe yet: there is nothing to refund until it is.",
    }),
  disputed: () =>
    apiError("CONFLICT", "PAYMENT_DISPUTED", {
      message: "This payment has an open dispute: it cannot be refunded until the dispute ends.",
    }),
  chargeShared: (message: string) => apiError("CONFLICT", "PAYMENT_CHARGE_SHARED", { message }),
  noStripeAccount: () =>
    apiError("CONFLICT", "NO_STRIPE_ACCOUNT", {
      message: "The store has no Stripe account to refund this payment from.",
    }),
  /** The payment's reservation is archived: no refund starts until it is restored. */
  reservationArchived: () =>
    apiError("CONFLICT", "RESERVATION_ARCHIVED", {
      message:
        "Not refunded: this payment's reservation is archived. Restore the reservation first, then refund the payment. Nothing was asked of Stripe.",
      i18nKey: "errors.reservationArchived",
    }),
  exceedsRefundable: (balance: OnlineRefundBalance, money: (amount: string) => string) =>
    apiError("CONFLICT", "REFUND_EXCEEDS_REFUNDABLE", {
      message:
        `Amount exceeds what is left to refund on this payment. ` +
        `Paid: ${money(balance.paid)}, already refunded: ${money(balance.refunded)}, ` +
        `being refunded: ${money(balance.inFlight)}, refundable: ${money(balance.refundable)}.`,
      details: { ...balance },
    }),
  alreadyInProgress: () =>
    apiError("CONFLICT", "REFUND_ALREADY_IN_PROGRESS", {
      message:
        "A refund of this payment is still being processed and its outcome is not known yet: refunding again could give the money back twice. Read the reservation's refunds for its outcome.",
    }),
  repeatUnconfirmed: (recent: RecentRefund, money: (amount: string) => string) =>
    apiError("CONFLICT", "REFUND_REPEAT_UNCONFIRMED", {
      message: `A refund of ${money(recent.amount)} was made on this payment at ${recent.refundedAt}${recent.by ? ` by ${recent.by}` : ""}, less than ${REFUND_REPEAT_WINDOW_MINUTES} minutes ago. Send confirmRepeat: true to refund the same amount again.`,
      details: { ...recent },
    }),
  exceedsAvailableBalance: (shortfall: StripeBalanceShortfall, money: (amount: string) => string) =>
    apiError("CONFLICT", "REFUND_EXCEEDS_AVAILABLE_BALANCE", {
      message:
        (shortfall.available === null
          ? `The Stripe balance of the account this payment was taken on, which other stores share, does not cover this refund (${money(shortfall.requested)}). `
          : `The store's available Stripe balance, less the refunds still being sent from it (${money(shortfall.available)}), does not cover this refund (${money(shortfall.requested)}). `) +
        "With this type of Stripe account, the platform cannot advance the difference: nothing was refunded. " +
        "Refund a smaller amount; a store's own Stripe account, set up from its payment settings, lifts this limit for its new payments.",
      details: { ...shortfall },
    }),
  balanceUnavailable: () =>
    apiError("INTERNAL_SERVER_ERROR", "REFUND_BALANCE_UNAVAILABLE", {
      message:
        "Stripe did not tell the store's balance, which this refund is checked against: nothing was refunded. Try again in a moment.",
      retryable: true,
    }),
  stripeUnavailable: () =>
    apiError("INTERNAL_SERVER_ERROR", "STRIPE_UNAVAILABLE", {
      message: "Stripe did not answer: nothing was refunded. Try again in a moment.",
      retryable: true,
    }),
  unavailable: () =>
    apiError("INTERNAL_SERVER_ERROR", "NOT_AVAILABLE_TO_THIS_AGENT", {
      message: "This Louez cannot refund online payments.",
    }),
};

/** Every code the refund of an online payment answers before anything is asked. */
export const STRIPE_REFUND_REFUSAL_CODES = [
  "PAYMENT_NOT_FOUND",
  "REFUND_AMOUNT_INVALID",
  "REFUND_CURRENCY_NOT_SUPPORTED",
  "REFUND_PAYMENT_TAKEN_BY_HAND",
  "PAYMENT_NOT_REFUNDABLE",
  "PAYMENT_NOT_SETTLED",
  "PAYMENT_DISPUTED",
  "PAYMENT_CHARGE_SHARED",
  "NO_STRIPE_ACCOUNT",
  "RESERVATION_ARCHIVED",
  "REFUND_EXCEEDS_REFUNDABLE",
  "REFUND_EXCEEDS_AVAILABLE_BALANCE",
  "REFUND_BALANCE_UNAVAILABLE",
  "REFUND_ALREADY_IN_PROGRESS",
  "REFUND_REPEAT_UNCONFIRMED",
  "STRIPE_UNAVAILABLE",
] as const;
