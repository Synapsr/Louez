import { isStripeRefundRow } from "@louez/utils";

export type ManualPaymentMethod = "cash" | "card" | "transfer" | "check" | "other";

export const isManualPaymentMethod = (method: string): method is ManualPaymentMethod =>
  method === "cash" ||
  method === "card" ||
  method === "transfer" ||
  method === "check" ||
  method === "other";

export interface PaymentRefundState {
  id: string;
  amount: string;
  type: string;
  method: string;
  status: string;
  refundOfPaymentId: string | null;
  /** On a late fee kept from the deposit, that payment. */
  retainedFromPaymentId?: string | null;
  /** An invoice bills it, or a credit note its refund. */
  invoiced?: boolean;
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
}

const REFUNDABLE_PAYMENT_TYPES = new Set([
  "rental",
  "damage",
  "adjustment",
  "deposit_capture",
  "late_fee",
]);

/**
 * What is left to give back on a payment. A Stripe refund linked to its charge
 * is left out: the webhook already took it off the charge's amount.
 */
export const getRemainingRefundableAmount = (
  payment: PaymentRefundState,
  payments: PaymentRefundState[],
) => {
  const alreadyRefunded = payments
    .filter(
      (candidate) =>
        candidate.status === "completed" &&
        candidate.refundOfPaymentId === payment.id &&
        !isStripeRefundRow(candidate),
    )
    .reduce((total, candidate) => total + Number(candidate.amount), 0);

  return Math.max(0, Math.round((Number(payment.amount) - alreadyRefunded) * 100) / 100);
};

/**
 * A late fee kept from the deposit is deleted until it is invoiced, and goes back with
 * the deposit; once invoiced, only a refund corrects it, with its credit note.
 */
export const isManualPaymentRefundEligible = (
  payment: PaymentRefundState,
  payments: PaymentRefundState[],
) =>
  isManualPaymentMethod(payment.method) &&
  payment.status === "completed" &&
  payment.refundOfPaymentId === null &&
  (!payment.retainedFromPaymentId || payment.invoiced === true) &&
  REFUNDABLE_PAYMENT_TYPES.has(payment.type) &&
  Number(payment.amount) > 0 &&
  getRemainingRefundableAmount(payment, payments) > 0;

/**
 * Why a payment cannot be deleted, as the server refuses it (`PAYMENT_INVOICED`): an
 * invoice bills it, or a credit note its refund. Null when nothing does.
 */
export const paymentDeletionBlock = (payment: PaymentRefundState): "invoiced" | "credited" | null =>
  payment.invoiced ? (payment.refundOfPaymentId === null ? "invoiced" : "credited") : null;
