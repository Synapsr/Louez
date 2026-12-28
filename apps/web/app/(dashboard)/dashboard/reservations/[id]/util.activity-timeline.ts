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
  paymentType: "rental" | "deposit" | "damage" | "adjustment" | "lateFee" | null;
  amount: number | null;
  sign: "+" | "-" | "";
  tone: PaymentActivityTone;
}

/** The payment types recorded by hand, by their key among `payment.types`. */
const RECORDED_TYPES: Record<string, PaymentActivityDisplay["paymentType"]> = {
  rental: "rental",
  deposit: "deposit",
  damage: "damage",
  adjustment: "adjustment",
  late_fee: "lateFee",
};

const toAmount = (value: unknown): number | null => {
  const amount =
    typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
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
      const type =
        typeof metadata?.type === "string" ? (RECORDED_TYPES[metadata.type] ?? null) : null;
      // A negative adjustment carries its own minus.
      if (amount !== null && amount < 0) return { ...display, paymentType: type, tone: "out" };
      return { ...display, paymentType: type, sign: "+", tone: "in" };
    }
    case "payment_updated": {
      // A refund recorded by hand, or one Stripe reported (`refundAmount`).
      const refundAmount = toAmount(metadata?.refundAmount);
      if (metadata?.action === "refunded" || refundAmount !== null) {
        return {
          ...display,
          title: "refund",
          amount: amount ?? refundAmount,
          sign: "-",
          tone: "out",
        };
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

/** What a late fee's line says besides its amount: how late the return was, and why it was cancelled. */
export const lateFeeActivityView = (
  activityType: string,
  metadata: ActivityMetadata,
): { lateMinutes: number | null; reason: string | null } | null => {
  if (!activityType.startsWith("late_fee_")) return null;
  const { lateMinutes, reason } = metadata ?? {};
  return {
    lateMinutes: typeof lateMinutes === "number" && lateMinutes > 0 ? lateMinutes : null,
    reason: typeof reason === "string" && reason ? reason : null,
  };
};

/** The ink of an event's icon in the history: what the event means, at a glance. */
export type ActivityIconTone = "success" | "destructive" | "warning" | "info" | "muted";

const ICON_TONE_BY_TYPE: Partial<Record<string, ActivityIconTone>> = {
  confirmed: "success",
  picked_up: "success",
  payment_added: "success",
  payment_received: "success",
  deposit_released: "success",
  inspection_departure_completed: "success",
  inspection_return_completed: "success",
  inspection_signed: "success",
  quote_accepted: "success",
  contract_signed: "success",
  prepared: "success",
  rejected: "destructive",
  cancelled: "destructive",
  payment_failed: "destructive",
  deposit_captured: "destructive",
  deposit_failed: "destructive",
  inspection_damage_detected: "destructive",
  quote_declined: "destructive",
  modified: "warning",
  payment_updated: "warning",
  deposit_authorized: "warning",
  partial_return_cancelled: "warning",
  preparation_cleared: "warning",
  inspection_reopened: "warning",
  restored: "info",
  returned: "info",
  partial_return: "info",
  late_fee_applied: "warning",
  late_fee_adjusted: "warning",
};

/**
 * The tone of an event's icon: green for what went through, red for what failed
 * or ended it, amber for what changed or needs a look, blue for what came back.
 * Damages declared are red; money given back, a payment deleted, a payment link
 * sent and a refund of an online payment (`isRefund`) stay muted, as the rest.
 */
export const getActivityIconTone = (
  activityType: string,
  metadata: ActivityMetadata,
  { isRefund = false }: { isRefund?: boolean } = {},
): ActivityIconTone => {
  if (activityType === "payment_added" && metadata?.type === "damage") return "destructive";
  if (isRefund) return "muted";
  const payment = getPaymentActivityDisplay(activityType, metadata);
  if (payment.tone === "out" || payment.tone === "request" || payment.title === "deleted") {
    return "muted";
  }
  return ICON_TONE_BY_TYPE[activityType] ?? "muted";
};

interface ReceivedLike {
  activityType: string;
  metadata: ActivityMetadata;
  createdAt: Date | string;
}

/** Two reports of one online payment land within this span of each other. */
const SAME_PAYMENT_MS = 2 * 60_000;

/**
 * One online payment reported twice (Stripe's webhook and the return page, or
 * an older writer beside the current one) is told once in the history: same
 * intent or checkout session; or, when one of the two reports carries no
 * Stripe id (an older writer, a payment rebuilt from the payments), the same
 * amount within two minutes. Two reports that each name their own intent or
 * session are two payments, never merged. The report that names Stripe is
 * kept. Order is kept; nothing else is touched.
 */
export const withoutRepeatedPayments = <T extends ReceivedLike>(activities: readonly T[]): T[] => {
  const kept: T[] = [];
  const ids = (activity: T) =>
    [activity.metadata?.paymentIntentId, activity.metadata?.checkoutSessionId].filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    );
  const sameAs = (a: T, b: T) => {
    const idsA = ids(a);
    const idsB = ids(b);
    if (idsA.some((id) => idsB.includes(id))) return true;
    // Both name their own payment: two payments, whatever their amounts.
    if (idsA.length > 0 && idsB.length > 0) return false;
    const amountA = toAmount(a.metadata?.amount);
    const amountB = toAmount(b.metadata?.amount);
    return (
      amountA !== null &&
      amountA === amountB &&
      Math.abs(new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) <= SAME_PAYMENT_MS
    );
  };
  for (const activity of activities) {
    if (activity.activityType !== "payment_received") {
      kept.push(activity);
      continue;
    }
    const index = kept.findIndex(
      (other) => other.activityType === "payment_received" && sameAs(other, activity),
    );
    if (index === -1) kept.push(activity);
    else if (activity.metadata?.method === "stripe" && kept[index].metadata?.method !== "stripe")
      kept[index] = activity;
  }
  return kept;
};
