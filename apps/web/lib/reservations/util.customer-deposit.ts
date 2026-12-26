/**
 * The customer's reading of a reservation deposit: one state built from the
 * card hold's status, its expiry and the deposit received and given back,
 * so the account page can say where the money stands without exposing the
 * store's internal vocabulary (card_saved, requires_capture, …).
 */

import { isDepositHeld, type OnlineDeposit } from "@louez/payments/collector";
import { isProcessorKey, PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { refundRowCounts } from "@louez/utils";

export interface DepositPaymentLike {
  type: string;
  status: string;
  method: string;
  /** With `method`, tells a refund asked of the store's own processor (`refundRowCounts`). */
  refundOfPaymentId?: string | null;
  /** Tell a Stripe refund row (`refundRowCounts`): one still pending at Stripe counts. */
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  checkoutSessionId?: string | null;
  /** The store's own processor it was made on. */
  processor?: string | null;
  amount: string | number;
  notes?: string | null;
  paidAt?: Date | null;
  createdAt: Date;
}

export interface CustomerDepositInput {
  depositAmount: string | number;
  depositStatus: string | null;
  depositAuthorizationExpiresAt: Date | null;
  payments: readonly DepositPaymentLike[];
  now?: Date;
}

export type CustomerDepositView =
  | { kind: "not_required" }
  /** No card known for the deposit: the store collects it at pickup. */
  | { kind: "to_provide"; amount: number }
  /** Card saved at checkout, hold not placed yet. */
  | { kind: "card_saved"; amount: number }
  /** `imprint`: their card answers for it, with nothing blocked (`DepositKind`). */
  | { kind: "held"; amount: number; expiresAt: Date | null; imprint: boolean }
  | { kind: "hold_expired"; amount: number }
  | { kind: "released"; amount: number; imprint: boolean }
  | {
      kind: "captured";
      amount: number;
      capturedAmount: number;
      releasedAmount: number;
      reason: string | null;
      capturedAt: Date | null;
      /** Asked for, and the card not charged yet. */
      collecting: boolean;
    }
  | { kind: "failed"; amount: number }
  /** Cash, cheque or transfer received by the store, or paid online. */
  | { kind: "collected"; amount: number; method: string; receivedAt: Date | null }
  | {
      kind: "returned";
      amount: number;
      returnedAmount: number;
      method: string;
      returnedAt: Date | null;
      partial: boolean;
    };

export const DEPOSIT_HOLD_DAYS = 7;

const toAmount = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  const amount = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(amount) ? amount : 0;
};

const completed = (payments: readonly DepositPaymentLike[], type: string) =>
  payments.filter((payment) => payment.type === type && payment.status === "completed");

const latest = (payments: readonly DepositPaymentLike[]): DepositPaymentLike | undefined =>
  [...payments].sort(
    (a, b) => (b.paidAt ?? b.createdAt).getTime() - (a.paidAt ?? a.createdAt).getTime(),
  )[0];

const sum = (payments: readonly DepositPaymentLike[]): number =>
  payments.reduce((total, payment) => total + toAmount(payment.amount), 0);

/** The deposit a card answers for without blocking anything on it, as its hold's row says. */
export const isDepositImprint = (
  payments: readonly Pick<DepositPaymentLike, "type" | "processor">[],
): boolean =>
  payments.some(
    ({ type, processor }) =>
      type === "deposit_hold" &&
      isProcessorKey(processor) &&
      PROCESSOR_MANIFESTS[processor].deposit === "imprint",
  );

const pendingCapture = <Payment extends Pick<DepositPaymentLike, "type" | "status">>(
  payments: readonly Payment[],
) => payments.find(({ type, status }) => type === "deposit_capture" && status === "pending");

/** What the store kept of a deposit and is still being charged to the card; null once settled. */
export const getDepositCollecting = (
  payments: readonly Pick<DepositPaymentLike, "type" | "status" | "amount">[],
): number | null => {
  const capture = pendingCapture(payments);
  return capture ? toAmount(capture.amount) : null;
};

export const getCustomerDepositView = ({
  depositAmount,
  depositStatus,
  depositAuthorizationExpiresAt,
  payments,
  now = new Date(),
}: CustomerDepositInput): CustomerDepositView => {
  const amount = toAmount(depositAmount);
  const collected = completed(payments, "deposit");
  const returned = payments.filter(
    (payment) => payment.type === "deposit_return" && refundRowCounts(payment),
  );

  if (amount <= 0 && collected.length === 0) return { kind: "not_required" };

  // A live or settled card hold is the most precise information there is.
  if (depositStatus === "authorized") {
    if (depositAuthorizationExpiresAt && depositAuthorizationExpiresAt < now) {
      return { kind: "hold_expired", amount };
    }
    return {
      kind: "held",
      amount,
      expiresAt: depositAuthorizationExpiresAt,
      imprint: isDepositImprint(payments),
    };
  }
  if (depositStatus === "captured") {
    const pending = pendingCapture(payments);
    const capture = pending ?? latest(completed(payments, "deposit_capture"));
    const capturedAmount = capture ? toAmount(capture.amount) : amount;
    return {
      kind: "captured",
      amount,
      capturedAmount,
      releasedAmount: Math.max(0, amount - capturedAmount),
      reason: capture?.notes?.trim() || null,
      capturedAt: capture?.paidAt ?? capture?.createdAt ?? null,
      collecting: pending !== undefined,
    };
  }
  if (depositStatus === "released") {
    return { kind: "released", amount, imprint: isDepositImprint(payments) };
  }

  // Money the store took by hand (cash, cheque, transfer), or online on its own processor.
  if (collected.length > 0) {
    const collectedAmount = sum(collected);
    const receipt = latest(collected);
    if (returned.length > 0) {
      const refund = latest(returned);
      const returnedAmount = sum(returned);
      return {
        kind: "returned",
        amount: collectedAmount,
        returnedAmount,
        method: refund?.method ?? "other",
        returnedAt: refund?.paidAt ?? refund?.createdAt ?? null,
        partial: returnedAmount < collectedAmount,
      };
    }
    return {
      kind: "collected",
      amount: collectedAmount,
      method: receipt?.method ?? "other",
      receivedAt: receipt?.paidAt ?? receipt?.createdAt ?? null,
    };
  }

  if (depositStatus === "failed") return { kind: "failed", amount };
  if (depositStatus === "card_saved") return { kind: "card_saved", amount };
  return { kind: "to_provide", amount };
};

/**
 * How a customer leaves a deposit online: blocked on their card, promised by it with nothing
 * blocked, or paid, then given back.
 */
export type OnlineDepositWay = "hold" | "imprint" | "pay";

export const onlineDepositWay = (deposit: OnlineDeposit | null): OnlineDepositWay | null =>
  deposit && (deposit === "imprint" ? "imprint" : isDepositHeld(deposit) ? "hold" : "pay");

const TO_PROVIDE_KEYS = {
  hold: "to_provide_online",
  imprint: "to_provide_imprint",
  pay: "to_pay_online",
} as const satisfies Record<OnlineDepositWay, string>;

/** The words of a deposit's state, under `storefront.account.depositCard.states`. */
export const depositStateKey = (
  deposit:
    | { kind: "to_provide"; online: OnlineDepositWay | null }
    | { kind: "returned"; partial: boolean }
    | { kind: "held" | "released"; imprint: boolean }
    | { kind: "captured"; collecting: boolean }
    | {
        kind: Exclude<
          CustomerDepositView["kind"],
          "to_provide" | "returned" | "held" | "released" | "captured"
        >;
      },
) => {
  if (deposit.kind === "to_provide" && deposit.online) return TO_PROVIDE_KEYS[deposit.online];
  if (deposit.kind === "held" && deposit.imprint) return "imprint";
  if (deposit.kind === "released" && deposit.imprint) return "imprint_released";
  if (deposit.kind === "captured" && deposit.collecting) return "collecting";
  return deposit.kind === "returned" && deposit.partial ? "partially_returned" : deposit.kind;
};

/**
 * The day from which a card held on request covers as much of the rental as it can: up to the
 * return, else from the pickup. Null once it has come: there is nothing to wait for.
 */
export const depositHoldBestFrom = ({
  startDate,
  endDate,
  now = new Date(),
}: {
  startDate: Date;
  endDate: Date;
  now?: Date;
}): Date | null => {
  const from = new Date(
    Math.min(startDate.getTime(), endDate.getTime() - DEPOSIT_HOLD_DAYS * 24 * 60 * 60 * 1000),
  );
  return from > now ? from : null;
};

export interface DepositAuthorizationWindowInput {
  view: CustomerDepositView;
  status: string;
  startDate: Date;
  /** How the store takes deposits online; null when it does not. */
  way: OnlineDepositWay | null;
  now?: Date;
}

const AUTHORIZABLE_KINDS: ReadonlySet<CustomerDepositView["kind"]> = new Set([
  "to_provide",
  "card_saved",
  "failed",
]);

/**
 * A card hold lasts seven days, so the customer is only offered to place it
 * once pickup is that close (or the rental has started), on a confirmed
 * reservation of a store that takes deposits online. One they pay waits as long: the
 * money is theirs until then. A card that only answers for it does as soon as they wish.
 */
export const canAuthorizeDepositOnline = ({
  view,
  status,
  startDate,
  way,
  now = new Date(),
}: DepositAuthorizationWindowInput): boolean => {
  if (!way || !AUTHORIZABLE_KINDS.has(view.kind)) return false;
  if (status !== "confirmed" && status !== "ongoing") return false;
  if (way === "imprint") return true;
  const windowMs = DEPOSIT_HOLD_DAYS * 24 * 60 * 60 * 1000;
  return startDate.getTime() - now.getTime() <= windowMs;
};
