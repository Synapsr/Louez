import type { LateFeeRule, StoreSettings } from "@louez/types";

import { roundDownToMinorUnit } from "./billing-money";
import { isMarketplaceBooking } from "./pricing";
import {
  getSettledPaymentAmount,
  isPaymentInCurrency,
  type SettledPaymentRow,
} from "./util.payment-movement";

/**
 * The late fee rule a new reservation keeps: the store's, null when it charges
 * none. A marketplace booking keeps none: its customer never saw the rule.
 */
export const lateFeeRuleOfBooking = (
  settings: Pick<StoreSettings, "lateFees"> | null | undefined,
  booking: { source?: string | null; salesChannel?: string | null },
): LateFeeRule | null => {
  const rule = settings?.lateFees;
  if (!rule || isMarketplaceBooking(booking)) return null;
  return {
    method: rule.method,
    amount: rule.amount,
    graceMinutes: rule.graceMinutes,
    cap: rule.cap,
  };
};

/** A row of `reservation_late_fees`, as its balance reads it. */
export interface LateFeeAmountRow {
  readonly amount: string | number;
  readonly cancelledAt: Date | string | null;
}

const toHundredths = (value: string | number): number => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
};

/** What a reservation's late returns charge, in its currency: the undone ones left out. */
export const getLateFeeTotal = (lateFees: readonly LateFeeAmountRow[]): number =>
  lateFees.reduce(
    (sum, fee) => (fee.cancelledAt === null ? sum + toHundredths(fee.amount) : sum),
    0,
  ) / 100;

/** A payment row as the balance reads it: with what a capture under way takes, on its hold. */
export interface LateFeePaymentRow extends SettledPaymentRow {
  readonly lateFeeReserved?: string | number | null;
  readonly lateFeeReservedUntil?: Date | string | null;
}

/** The late fees the captures under way take, in the reservation's currency: to collect no other way. */
export const getLateFeesReserved = (
  payments: readonly LateFeePaymentRow[],
  now: Date = new Date(),
): number =>
  payments.reduce(
    (sum, row) =>
      row.lateFeeReservedUntil && new Date(row.lateFeeReservedUntil) > now
        ? sum + toHundredths(row.lateFeeReserved ?? 0)
        : sum,
    0,
  ) / 100;

/**
 * Where the customer stands on a reservation's late fees, in its currency:
 * `applied`, what the returns charged, the undone ones left out; `paid`, the
 * completed `late_fee` payments less their refunds; `due`, what can still be
 * asked, less what a capture under way takes (`getLateFeesReserved`), never
 * below zero and nothing on a cancelled reservation. Kept apart from the
 * rental's balance (`getRentalBalance`): neither settles the other.
 */
export function getLateFeeBalance(
  reservation: {
    readonly status: string;
    readonly lateFees: readonly LateFeeAmountRow[];
    readonly payments: readonly LateFeePaymentRow[];
  },
  currency: string,
): { applied: number; paid: number; due: number } {
  const applied = toHundredths(getLateFeeTotal(reservation.lateFees));
  const paid = Math.max(
    0,
    toHundredths(getSettledPaymentAmount(reservation.payments, "late_fee", currency)),
  );
  const reserved = toHundredths(getLateFeesReserved(reservation.payments));
  return {
    applied: applied / 100,
    paid: paid / 100,
    due:
      reservation.status === "cancelled"
        ? 0
        : roundDownToMinorUnit(Math.max(0, applied - paid - reserved) / 100, currency),
  };
}

/**
 * The late fees kept from the deposit instead of paid apart: money already
 * received as the deposit, or as the capture of its hold, and no longer to give
 * back with it. One refunded by hand since stays kept: the customer got that
 * money apart from the deposit. The rows must hold `retainedFromPaymentId`.
 */
export const getLateFeesKeptFromDeposit = (
  payments: readonly SettledPaymentRow[],
  currency?: string,
): number =>
  payments
    .filter(
      (row) =>
        row.type === "late_fee" &&
        row.retainedFromPaymentId &&
        row.status === "completed" &&
        (!currency || isPaymentInCurrency(row, currency)),
    )
    .reduce((sum, row) => sum + toHundredths(row.amount), 0) / 100;

/**
 * What the store keeps of the deposit for damages, in the reservation's
 * currency: the damages it recorded or, when they come to more, what it said it
 * kept of the captures that took late fees too, less what was given back of
 * them since: a refund takes that part first, the late fees last.
 */
export const getKeptForDamages = (
  payments: readonly SettledPaymentRow[],
  currency?: string,
): number => {
  const captures = payments.reduce((sum, row) => {
    if (row.type !== "deposit_capture" || row.status !== "completed" || !row.keptAmount) return sum;
    if (currency && !isPaymentInCurrency(row, currency)) return sum;
    const lateFees = payments
      .filter((fee) => fee.retainedFromPaymentId === row.id && fee.status === "completed")
      .reduce((total, fee) => total + toHundredths(fee.amount), 0);
    return (
      sum + Math.min(toHundredths(row.keptAmount), Math.max(0, toHundredths(row.amount) - lateFees))
    );
  }, 0);
  return Math.max(0, getSettledPaymentAmount(payments, "damage", currency), captures / 100);
};
