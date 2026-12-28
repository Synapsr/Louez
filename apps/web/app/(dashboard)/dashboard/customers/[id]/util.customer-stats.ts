import {
  getLateFeeBalance,
  getRentalPaid,
  getRentalRemaining,
  getReservationRentalAmount,
  type LateFeeAmountRow,
} from "@louez/utils";

import { type PaymentLike, getDepositTotals } from "@/lib/reservations/util.payment-status";

import type {
  CustomerHistoryReservation,
  CustomerReservationBalance,
  CustomerStats,
} from "./customer-detail.types";

type ReservationStatus = CustomerHistoryReservation["status"];

/** Still to deal with: requests, quotes, bookings to come and rentals out. Soonest first. */
const UPCOMING_STATUSES: ReadonlySet<ReservationStatus> = new Set([
  "pending",
  "quote",
  "confirmed",
  "ongoing",
]);

/** Where a payment is expected, as the reservation list shows it (quotes owe nothing yet). */
const PAYMENT_STATUSES: ReadonlySet<ReservationStatus> = new Set([
  "pending",
  "confirmed",
  "ongoing",
]);

/** A rental that took place or is taking place. */
const RENTED_STATUSES: ReadonlySet<ReservationStatus> = new Set([
  "confirmed",
  "ongoing",
  "completed",
]);

/**
 * One reservation's money, read as its own page reads it: the rental is its
 * stored total, settled by `getRentalPaid` in the reservation's currency; the
 * deposit by `getDepositTotals`; the late fees, owed apart, by `getLateFeeBalance`.
 */
export const getReservationBalance = (
  reservation: {
    status: ReservationStatus;
    totalAmount: string;
    depositAmount: string;
    currency: string | null;
    payments: readonly PaymentLike[];
    lateFees: readonly LateFeeAmountRow[];
  },
  storeCurrency: string,
): CustomerReservationBalance => {
  const currency = reservation.currency || storeCurrency;
  const rentalPaid = getRentalPaid(reservation.payments, currency);
  const { collected, returned } = getDepositTotals(reservation.payments);
  return {
    rentalAmount: getReservationRentalAmount(reservation),
    rentalPaid,
    rentalRemaining: getRentalRemaining(reservation, rentalPaid, currency),
    depositAmount: Number(reservation.depositAmount) || 0,
    depositCollected: collected,
    depositReturned: returned,
    lateFeeDue: getLateFeeBalance(reservation, currency).due,
  };
};

/**
 * "Total dépensé" is the rental payments received, refunds subtracted
 * (`getRentalPaid`), whatever became of the reservation: the customer list
 * sums the same in SQL (`packages/api/src/routers/dashboard/customers.ts`).
 * The average basket divides it by the reservations that received a payment.
 */
export const getCustomerStats = (
  reservations: Pick<CustomerHistoryReservation, "status" | "balance">[],
): CustomerStats => {
  const paid = reservations.flatMap((reservation) =>
    reservation.balance && reservation.balance.rentalPaid > 0
      ? [reservation.balance.rentalPaid]
      : [],
  );
  const totalSpent = paid.reduce((sum, amount) => sum + amount, 0);
  return {
    totalReservations: reservations.length,
    completedReservations: reservations.filter((reservation) => reservation.status === "completed")
      .length,
    totalSpent,
    avgOrderValue: paid.length > 0 ? totalSpent / paid.length : 0,
  };
};

/** "Dernière location": the start of the latest rental that has begun, never a booking date. */
export const getLastRentalStart = (
  reservations: Pick<CustomerHistoryReservation, "status" | "startDate">[],
  now = new Date(),
): Date | null =>
  reservations.reduce<Date | null>((latest, reservation) => {
    if (!RENTED_STATUSES.has(reservation.status) || reservation.startDate > now) return latest;
    return latest === null || reservation.startDate > latest ? reservation.startDate : latest;
  }, null);

/**
 * The history in two groups: what is still to deal with, soonest first, and
 * what is over (completed, cancelled, rejected, declined), latest first.
 */
export const splitCustomerHistory = <
  T extends Pick<CustomerHistoryReservation, "status" | "startDate">,
>(
  reservations: T[],
): { upcoming: T[]; past: T[] } => ({
  upcoming: reservations
    .filter((reservation) => UPCOMING_STATUSES.has(reservation.status))
    .toSorted((left, right) => left.startDate.getTime() - right.startDate.getTime()),
  past: reservations
    .filter((reservation) => !UPCOMING_STATUSES.has(reservation.status))
    .toSorted((left, right) => right.startDate.getTime() - left.startDate.getTime()),
});

/**
 * Whether a reservation still waits for money: part of the rental or of the
 * deposit. A live deposit hold on the card stands for the deposit, as in
 * `getReservationMoneyBadge`.
 */
export const isReservationOwing = (
  reservation: Pick<CustomerHistoryReservation, "status" | "balance">,
): reservation is typeof reservation & { balance: CustomerReservationBalance } =>
  PAYMENT_STATUSES.has(reservation.status) &&
  reservation.balance !== undefined &&
  (reservation.balance.rentalRemaining > 0 ||
    (reservation.balance.depositCollected < reservation.balance.depositAmount &&
      !reservation.balance.depositAuthorized));
