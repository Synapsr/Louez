/**
 * One reading of a reservation's payments, shared by the account list and
 * the reservation page. Whether the rental is settled is its balance
 * (`getRentalBalance`, `@louez/utils`); deposits, holds and refunds
 * are read here.
 */

import {
  getLateFeesKeptFromDeposit,
  getRentalPaid,
  getSettledPaymentAmount,
  isCustomerDepositHoldRow,
  isPaymentReceipt,
  isStripeRefundRow,
  refundRowCounts,
} from "@louez/utils";

export interface PaymentLike {
  id?: string;
  type: string;
  status: string;
  amount: string | number;
  /** Set on the row that gives money back for another row. */
  refundOfPaymentId?: string | null;
  /** Stripe ids: together they tell a Stripe refund row from the charge it refunds. */
  stripeRefundId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
  /** With `currency`, tells a Stripe payment, whose currency is its own. */
  method?: string;
  currency?: string | null;
  /** On a late fee kept from the deposit: the payment it is kept from. */
  retainedFromPaymentId?: string | null;
  /** On a hold Louez decided against, until the provider released it. */
  releaseOwedAt?: Date | string | null;
}

/**
 * Whether the payment the customer just made has landed (`received`), is still
 * on its way (`processing`), or nothing was paid (`unpaid`). It says nothing of
 * what remains: a deposit received leaves the balance due.
 */
export type ReservationPaymentStatus = "received" | "processing" | "unpaid";

// One in-memory definition of a Stripe refund row, shared with the cash ledger.
export { isStripeRefundRow };

/** A row that gives money back: a refund of another row, or a deposit return. */
export const isRefundRow = (payment: PaymentLike): boolean =>
  Boolean(payment.refundOfPaymentId) ||
  isStripeRefundRow(payment) ||
  payment.type === "deposit_return";

/**
 * A refund that gave nothing back: Stripe reported it failed or canceled. Its row counts
 * for nothing, and is never shown as money given back.
 */
export const isFailedRefundRow = (payment: PaymentLike): boolean =>
  isRefundRow(payment) && (payment.status === "failed" || payment.status === "cancelled");

/** Stripe's word on a refund asked through Louez, by the refund row it made (`reservation.refunds`). */
export type RefundStatusByRow = ReadonlyMap<string, "pending" | "succeeded" | "failed">;

export const refundStatusByRow = (
  refunds: readonly {
    refundPaymentId: string | null;
    status: "pending" | "succeeded" | "failed";
  }[],
): RefundStatusByRow =>
  new Map(
    refunds.flatMap((refund) =>
      refund.refundPaymentId ? [[refund.refundPaymentId, refund.status] as const] : [],
    ),
  );

/**
 * What a payment row is, for whoever shows it: money the store took (`receipt`), a card
 * hold (`hold`), or money given back (`refund`, by hand or through Stripe, in each of its
 * shapes, `isRefundRow`). Louez counts a refund as Stripe counts it (its row counts from
 * the moment Stripe made it, `pending` while Stripe states it so, `refundRowCounts`) but
 * states it made only when it knows: a refund is `failed` when it gave nothing back;
 * `processing` while its row is pending or the operation Louez asked it with waits for
 * Stripe's final word; `done` once that operation succeeded, or when the store
 * recorded it by hand (its own word); `issued` for a Stripe refund no operation of Louez's
 * follows (made in Stripe's own dashboard, by the extension, or before operations existed):
 * Stripe made it, and nothing stored says whether it settled. The one reading of the
 * payment card, the history and the customer's page; the totals read the rows by their own
 * rules.
 */
export type RefundState = "done" | "issued" | "processing" | "failed";

export type PaymentRowReading =
  | { kind: "receipt" }
  | { kind: "hold" }
  | { kind: "refund"; state: RefundState };

/** A refund that went through Stripe, in any of its shapes. */
const isStripeRefund = (payment: PaymentLike) =>
  payment.method === "stripe" || isStripeRefundRow(payment);

export const readPaymentRow = (
  payment: PaymentLike,
  refundStatuses: RefundStatusByRow = new Map(),
): PaymentRowReading => {
  if (payment.type === "deposit_hold") return { kind: "hold" };
  if (!isRefundRow(payment)) return { kind: "receipt" };
  const stated = payment.id ? refundStatuses.get(payment.id) : undefined;
  if (isFailedRefundRow(payment) || stated === "failed") return { kind: "refund", state: "failed" };
  if (stated === "pending" || payment.status === "pending") {
    return { kind: "refund", state: "processing" };
  }
  if (stated === "succeeded" || !isStripeRefund(payment)) return { kind: "refund", state: "done" };
  return { kind: "refund", state: "issued" };
};

/**
 * A payment Stripe counts as refunded in full (status `refunded`): `done`, said refunded,
 * only when every refund of it is known made; else `issued`, never said refunded. Done
 * needs all of:
 * - no refund id stamped on the payment itself (the oldest webhooks' shape, whose refund
 *   has no row of its own to read);
 * - no Stripe refund row of the reservation without a link to a payment: the rows cannot
 *   tell whether such a refund came off this payment or another of the reservation, so
 *   Louez stays neutral;
 * - at least one refund linked to it, and each reading `done` by `readPaymentRow` (none
 *   issued, in progress or failed).
 */
export const refundedPaymentState = (
  payment: PaymentLike,
  payments: readonly PaymentLike[],
  refunds: readonly {
    refundPaymentId: string | null;
    status: "pending" | "succeeded" | "failed";
  }[],
): "done" | "issued" => {
  if (payment.stripeRefundId) return "issued";
  const unlinkedStripeRefund = payments.some(
    (candidate) => isStripeRefundRow(candidate) && !candidate.refundOfPaymentId,
  );
  if (unlinkedStripeRefund) return "issued";
  const statuses = refundStatusByRow(refunds);
  const linked = payments.filter(
    (candidate) => payment.id !== undefined && candidate.refundOfPaymentId === payment.id,
  );
  const allMade =
    linked.length > 0 &&
    linked.every((candidate) => {
      const read = readPaymentRow(candidate, statuses);
      return read.kind === "refund" && read.state === "done";
    });
  return allMade ? "done" : "issued";
};

/**
 * A payment of `type` still `pending` (3DS, webhook lag): money on its way in, never a
 * refund still pending at Stripe.
 */
export const hasPaymentInProgress = (payments: readonly PaymentLike[], type: string): boolean =>
  payments.some(
    (payment) => payment.type === type && payment.status === "pending" && isPaymentReceipt(payment),
  );

/** A rental payment on its way in (`hasPaymentInProgress`). */
export const hasRentalPaymentInProgress = (payments: readonly PaymentLike[]): boolean =>
  hasPaymentInProgress(payments, "rental");

/** A Stripe Checkout Session id as a payment's landing names it: `cs_` and its characters, at most 255. */
const CHECKOUT_SESSION_ID = /^cs_[A-Za-z0-9_]{1,252}$/;

/**
 * What the page reached after a payment (`?event=paid&session_id=`) says of it:
 * the payment of that Checkout Session only, refunds left out, has landed
 * (`received`) or is on its way (`processing`). A session given once, well
 * formed, is the only one read: absent, given twice, malformed or oversized, or
 * naming no payment of the reservation, it says nothing (`unpaid`), so a deposit
 * received earlier never reads as the payment just made.
 */
export const getReservationPaymentStatus = (
  payments: readonly PaymentLike[],
  sessionId: string | readonly string[] | null | undefined,
): ReservationPaymentStatus => {
  if (typeof sessionId !== "string" || !CHECKOUT_SESSION_ID.test(sessionId)) return "unpaid";
  const rental = payments.filter(
    (payment) =>
      payment.type === "rental" &&
      !isRefundRow(payment) &&
      payment.stripeCheckoutSessionId === sessionId,
  );
  if (rental.some((payment) => payment.status === "completed")) return "received";
  if (hasRentalPaymentInProgress(rental)) return "processing";
  return "unpaid";
};

// What settles a rental, defined once beside the money it reads.
export { getRentalPaid };

/**
 * The deposit as the reservation's page reads it, by the shared refund rule
 * (`getSettledPaymentAmount`), as the cancellation preview reads it: `held`
 * is the completed deposits, less the completed returns linked to them, the
 * returns made apart and the late fees kept from them, never below zero. A return linked to a deposit that
 * is not completed gives back nothing that was held. `collected` is the
 * completed deposits received. `returned` is the completed returns themselves,
 * not a difference: a Stripe refund has already brought its deposit down to
 * its net amount, so it is in `returned` and no longer in `collected` or `held`.
 */
export const getDepositTotals = (
  payments: readonly PaymentLike[],
): { collected: number; returned: number; held: number } => {
  const collected = payments
    .filter(
      (payment) =>
        payment.type === "deposit" && payment.status === "completed" && !isRefundRow(payment),
    )
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const byId = new Map(payments.flatMap((payment) => (payment.id ? [[payment.id, payment]] : [])));
  // A late fee taken with a captured hold comes off that capture, not off this money.
  const keptFromCapture = (payment: PaymentLike) =>
    byId.get(payment.retainedFromPaymentId ?? "")?.type === "deposit_capture";
  const held = Math.max(
    0,
    getSettledPaymentAmount(payments, "deposit") -
      getSettledPaymentAmount(payments, "deposit_return") -
      getLateFeesKeptFromDeposit(payments.filter((payment) => !keptFromCapture(payment))),
  );
  const returned = payments
    .filter((payment) => {
      // A Stripe refund still pending at Stripe counts, as Stripe counts it.
      if (payment.type !== "deposit_return" || !refundRowCounts(payment)) return false;
      if (isStripeRefundRow(payment) || !payment.refundOfPaymentId) return true;
      const original = byId.get(payment.refundOfPaymentId);
      return original?.type === "deposit" && original.status === "completed";
    })
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  return { collected, returned, held };
};

/** Damage fees charged on top of the rental, refunds subtracted. */
export const getDamageFees = (payments: readonly PaymentLike[]): number =>
  getSettledPaymentAmount(payments, "damage");

/**
 * The deposit still owed back to the customer: what is held, less the damages
 * declared, as "Restituer la caution" already suggests it. Once that suggested
 * amount is returned, nothing is left to return.
 */
export const getDepositStillToReturn = (payments: readonly PaymentLike[]): number =>
  Math.max(0, getDepositTotals(payments).held - getDamageFees(payments));

/**
 * Whether the customer's card carries a live deposit hold: authorized and not yet
 * expired. It stands for the deposit, as at pick-up, though no money was taken; an
 * expired one leaves the deposit to collect.
 */
export const hasLiveDepositAuthorization = (
  reservation: {
    depositStatus?: string | null;
    depositAuthorizationExpiresAt?: Date | string | null;
  },
  now: Date = new Date(),
): boolean =>
  reservation.depositStatus === "authorized" &&
  (!reservation.depositAuthorizationExpiresAt ||
    new Date(reservation.depositAuthorizationExpiresAt) > now);

/** Less than a cent: what float sums of decimal amounts leave behind. */
const MONEY_EPSILON = 0.005;

/**
 * The statuses in which the store collects money. A request or a quote owes
 * nothing yet; a cancelled, refused or declined reservation owes nothing more.
 * Without a status (a caller that does not pass it), money is read as owed.
 */
export const isMoneyCollectedInStatus = (status?: string | null): boolean =>
  !status || ["confirmed", "ongoing", "completed"].includes(status);

/** A reservation that ended without a rental: whatever the store still holds goes back. */
export const isClosedWithoutRental = (status?: string | null): boolean =>
  status === "cancelled" || status === "rejected" || status === "declined";

export type ReservationMoneyBadge =
  | "paid"
  | "partial"
  | "unpaid"
  | "lateFeeToCollect"
  | "depositToCollect"
  | "depositToReturn"
  | "depositReturned"
  | "toRefund";

export interface ReservationMoneyReading {
  status?: string | null;
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /** `getDepositStillToReturn`: the deposit held, less the damages declared. */
  depositStillToReturn: number;
  /**
   * A deposit hold the customer's card still carries (`hasLiveDepositAuthorization`):
   * it stands for the deposit, nothing to collect.
   */
  depositAuthorized?: boolean;
  /** Still owed for late returns, apart from the rental (`getLateFeeBalance`). */
  lateFeeDue?: number;
}

export type ReservationDepositBadge = Extract<
  ReservationMoneyBadge,
  "depositToCollect" | "depositToReturn" | "depositReturned"
>;

/**
 * What the store has to do with a reservation's deposit, its rental left
 * out: collect it, unless a hold on the card stands for it (no longer once
 * the items are back); return it once the items are back, never before; or
 * that it went back. Null without a deposit, in a status that collects no
 * money, or with nothing to say.
 */
export const getReservationDepositBadge = ({
  status,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn,
  depositAuthorized = false,
}: Omit<
  ReservationMoneyReading,
  "rentalAmount" | "rentalPaid"
>): ReservationDepositBadge | null => {
  if (depositAmount <= 0 || !isMoneyCollectedInStatus(status)) return null;
  // Once the items are back, a deposit never collected is no longer asked for.
  const depositOwed = depositCollected + MONEY_EPSILON < depositAmount;
  if (depositOwed && !depositAuthorized && status !== "completed") return "depositToCollect";
  // Before the items are back, a deposit collected is simply held.
  const itemsBack = !status || status === "completed";
  if (itemsBack && depositStillToReturn > MONEY_EPSILON) return "depositToReturn";
  if (depositReturned > MONEY_EPSILON && depositStillToReturn <= MONEY_EPSILON) {
    return "depositReturned";
  }
  return null;
};

/**
 * The one money badge a reservation shows, in its header and on its payments
 * card: what the store has to do next with the money, or that it is settled.
 * Nothing is asked of a request or a quote, and nothing is collected on a
 * cancelled, refused or declined reservation: there, money still held reads
 * "to refund". A deposit hold the card carries leaves no deposit to collect.
 * The deposit is "to return" once the items are back, never before, and once
 * the late fees are settled: they may come off it. Null when there is nothing
 * to say.
 */
export const getReservationMoneyBadge = (
  reading: ReservationMoneyReading,
): ReservationMoneyBadge | null => {
  const { status, rentalAmount, rentalPaid, depositStillToReturn, lateFeeDue = 0 } = reading;
  const rentalSettled = rentalPaid + MONEY_EPSILON >= rentalAmount;
  if (isClosedWithoutRental(status)) {
    return rentalPaid + depositStillToReturn > MONEY_EPSILON ? "toRefund" : null;
  }
  if (!isMoneyCollectedInStatus(status)) {
    if (rentalPaid <= MONEY_EPSILON) return null;
    return rentalSettled ? "paid" : "partial";
  }
  if (!rentalSettled) return rentalPaid > MONEY_EPSILON ? "partial" : "unpaid";
  if (lateFeeDue > MONEY_EPSILON) return "lateFeeToCollect";
  return getReservationDepositBadge(reading) ?? "paid";
};

/**
 * The payment rows worth listing to the customer. Of the deposit holds, only the
 * one their card carries for the reservation, `depositPaymentIntentId`, with its
 * release: an authorization the store asked for and Stripe never confirmed, a
 * refused one and a second one on its way out are not theirs to read
 * (`isCustomerDepositHoldRow`). A hold that was captured is dropped, since the
 * capture row carries the amount actually taken and the hold row would show the
 * full deposit as "taken".
 */
export const getCustomerPaymentRows = <T extends PaymentLike>(
  payments: readonly T[],
  depositPaymentIntentId: string | null | undefined,
  refundStatuses?: RefundStatusByRow,
): T[] => {
  const captured = payments.some(
    (payment) => payment.type === "deposit_capture" && payment.status === "completed",
  );
  return payments.filter((payment) => {
    // A refund that gave nothing back is no money given back to the customer: its row
    // failed, or the operation that asked for it did (`readPaymentRow`).
    const read = readPaymentRow(payment, refundStatuses);
    if (read.kind === "refund" && read.state === "failed") return false;
    if (payment.type !== "deposit_hold") return true;
    if (!isCustomerDepositHoldRow(payment, depositPaymentIntentId)) return false;
    return !(captured && payment.status === "completed");
  });
};
