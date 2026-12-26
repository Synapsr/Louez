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
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  checkoutSessionId?: string | null;
}

const REFUNDABLE_PAYMENT_TYPES = new Set([
  "rental",
  "damage",
  "adjustment",
  "deposit_capture",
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
 * Refunds the store makes itself, then notes here: of a payment taken by hand, and of one
 * paid online on another processor than Stripe Connect, which Louez does not refund.
 */
export const isManualPaymentRefundEligible = (
  payment: PaymentRefundState,
  payments: PaymentRefundState[],
) =>
  payment.method !== "stripe" &&
  payment.status === "completed" &&
  payment.refundOfPaymentId === null &&
  REFUNDABLE_PAYMENT_TYPES.has(payment.type) &&
  Number(payment.amount) > 0 &&
  getRemainingRefundableAmount(payment, payments) > 0;
