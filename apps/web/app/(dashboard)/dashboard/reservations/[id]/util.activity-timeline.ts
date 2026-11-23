/**
 * How the reservation's history reads its money events, with the payments
 * card's own words and signs: money in is "+" and green, money given back is
 * "-" and neutral ("Restitution caution", "Remboursement"), never "+".
 */

type ActivityMetadata = Record<string, unknown> | null;

/** in: money collected · out: money given back · request: a payment link sent. */
export type PaymentActivityTone = "in" | "out" | "neutral" | "pending" | "failed" | "request";

export interface PaymentActivityDisplay {
  /** Replaces the activity's own title: money given back, or a payment deleted. */
  title: "depositReturn" | "refund" | "deleted" | null;
  /** The payment type of money recorded, shown beside "Paiement ajouté". */
  paymentType: "rental" | "deposit" | "damage" | "adjustment" | null;
  amount: number | null;
  sign: "+" | "-" | "";
  tone: PaymentActivityTone;
}

const RECORDED_TYPES = new Set(["rental", "deposit", "damage", "adjustment"]);

const toAmount = (value: unknown): number | null => {
  const amount = typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
  return Number.isFinite(amount) ? amount : null;
};

export const getPaymentActivityDisplay = (
  activityType: string,
  metadata: ActivityMetadata,
): PaymentActivityDisplay => {
  const amount = toAmount(metadata?.amount);
  const display: PaymentActivityDisplay = {
    title: null,
    paymentType: null,
    amount,
    sign: "",
    tone: "neutral",
  };
  if (metadata?.isPaymentRequest === true) return { ...display, tone: "request" };

  switch (activityType) {
    case "payment_added": {
      if (metadata?.type === "deposit_return") {
        return { ...display, title: "depositReturn", sign: "-", tone: "out" };
      }
      const type = typeof metadata?.type === "string" && RECORDED_TYPES.has(metadata.type)
        ? (metadata.type as PaymentActivityDisplay["paymentType"])
        : null;
      // A negative adjustment carries its own minus.
      if (amount !== null && amount < 0) return { ...display, paymentType: type, tone: "out" };
      return { ...display, paymentType: type, sign: "+", tone: "in" };
    }
    case "payment_updated": {
      // A refund recorded by hand, or one Stripe reported (`refundAmount`).
      const refundAmount = toAmount(metadata?.refundAmount);
      if (metadata?.action === "refunded" || refundAmount !== null) {
        return { ...display, title: "refund", amount: amount ?? refundAmount, sign: "-", tone: "out" };
      }
      if (metadata?.action === "deleted") return { ...display, title: "deleted" };
      return display;
    }
    case "payment_received":
    case "deposit_captured":
      return { ...display, sign: "+", tone: "in" };
    case "payment_initiated":
    case "deposit_authorized":
      return { ...display, tone: "pending" };
    case "payment_failed":
    case "payment_expired":
    case "deposit_failed":
      return { ...display, tone: "failed" };
    default:
      return display;
  }
};

/**
 * Events the history leaves out: the contract becoming final, logged as an
 * automatic "Réservation modifiée" in the same transaction as the creation,
 * confirmation, payment or quote acceptance already listed beside it.
 */
export const isHiddenActivity = (activityType: string, metadata: ActivityMetadata): boolean =>
  activityType === "modified" && metadata?.kind === "automatic_contract_validation";
