/**
 * One reading of a reservation's payments, shared by the account list and
 * the reservation page. "Paid" means the rental itself is settled: a
 * completed `rental` payment. Deposits, holds and refunds never count.
 */

import {
  getRentalPaid,
  getSettledPaymentAmount,
  isCustomerDepositHoldRow,
  isPaymentInCurrency,
  isStripeRefundRow,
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
  /** On a hold Louez decided against, until the provider released it. */
  releaseOwedAt?: Date | string | null;
}

export type ReservationPaymentStatus = "paid" | "processing" | "unpaid";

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

/** With `currency`, the reservation's, a payment in another currency pays nothing. */
export const isRentalPaid = (payments: readonly PaymentLike[], currency?: string): boolean =>
  payments.some(
    (payment) =>
      payment.type === "rental" &&
      payment.status === "completed" &&
      !isRefundRow(payment) &&
      (!currency || isPaymentInCurrency(payment, currency)),
  );

/** A rental payment still `pending` (3DS, webhook lag). */
export const hasRentalPaymentInProgress = (payments: readonly PaymentLike[]): boolean =>
  payments.some((payment) => payment.type === "rental" && payment.status === "pending");

export const getReservationPaymentStatus = (
  payments: readonly PaymentLike[],
): ReservationPaymentStatus => {
  if (isRentalPaid(payments)) return "paid";
  if (hasRentalPaymentInProgress(payments)) return "processing";
  return "unpaid";
};

// What settles a rental, defined once beside the money it reads.
export { getRentalPaid };

/**
 * The deposit as the reservation's page reads it, by the shared refund rule
 * (`getSettledPaymentAmount`), as the cancellation preview reads it: `held`
 * is the completed deposits, less the completed returns linked to them and
 * the returns made apart, never below zero. A return linked to a deposit that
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
  const held = Math.max(
    0,
    getSettledPaymentAmount(payments, "deposit") -
      getSettledPaymentAmount(payments, "deposit_return"),
  );
  const byId = new Map(payments.flatMap((payment) => (payment.id ? [[payment.id, payment]] : [])));
  const returned = payments
    .filter((payment) => {
      if (payment.type !== "deposit_return" || payment.status !== "completed") return false;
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
}

/**
 * The one money badge a reservation shows, in its header and on its payments
 * card: what the store has to do next with the money, or that it is settled.
 * Nothing is asked of a request or a quote, and nothing is collected on a
 * cancelled, refused or declined reservation: there, money still held reads
 * "to refund". The deposit is "to return" once the items are back, never
 * before. Null when there is nothing to say.
 */
export const getReservationMoneyBadge = ({
  status,
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn,
}: ReservationMoneyReading): ReservationMoneyBadge | null => {
  const rentalSettled = rentalPaid + MONEY_EPSILON >= rentalAmount;
  if (isClosedWithoutRental(status)) {
    return rentalPaid + depositStillToReturn > MONEY_EPSILON ? "toRefund" : null;
  }
  if (!isMoneyCollectedInStatus(status)) {
    if (rentalPaid <= MONEY_EPSILON) return null;
    return rentalSettled ? "paid" : "partial";
  }
  if (!rentalSettled) return rentalPaid > MONEY_EPSILON ? "partial" : "unpaid";
  if (depositAmount > 0) {
    // Once the items are back, a deposit never collected is no longer asked for.
    const depositOwed = depositCollected + MONEY_EPSILON < depositAmount;
    if (depositOwed && status !== "completed") return "depositToCollect";
    // Before the items are back, a deposit collected is simply held.
    const itemsBack = !status || status === "completed";
    if (itemsBack && depositStillToReturn > MONEY_EPSILON) return "depositToReturn";
    if (depositReturned > MONEY_EPSILON && depositStillToReturn <= MONEY_EPSILON) {
      return "depositReturned";
    }
  }
  return "paid";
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
): T[] => {
  const captured = payments.some(
    (payment) => payment.type === "deposit_capture" && payment.status === "completed",
  );
  return payments.filter((payment) => {
    // A refund that gave nothing back is no money given back to the customer.
    if (isFailedRefundRow(payment)) return false;
    if (payment.type !== "deposit_hold") return true;
    if (!isCustomerDepositHoldRow(payment, depositPaymentIntentId)) return false;
    return !(captured && payment.status === "completed");
  });
};
