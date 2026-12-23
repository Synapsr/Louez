import type { LateFeeRule, StoreSettings } from "@louez/types";

import { roundDownToMinorUnit } from "./billing-money";
import { isMarketplaceBooking } from "./pricing";
import { getSettledPaymentAmount, type SettledPaymentRow } from "./util.payment-movement";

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

/**
 * Where the customer stands on a reservation's late fees, in its currency:
 * `applied`, what the returns charged, the undone ones left out; `paid`, the
 * completed `late_fee` payments less their refunds; `due`, what can still be
 * asked, never below zero and nothing on a cancelled reservation. Kept apart
 * from the rental's balance (`getRentalBalance`): neither settles the other.
 */
export function getLateFeeBalance(
  reservation: {
    readonly status: string;
    readonly lateFees: readonly LateFeeAmountRow[];
    readonly payments: readonly SettledPaymentRow[];
  },
  currency: string,
): { applied: number; paid: number; due: number } {
  const applied = toHundredths(getLateFeeTotal(reservation.lateFees));
  const paid = Math.max(
    0,
    toHundredths(getSettledPaymentAmount(reservation.payments, "late_fee", currency)),
  );
  return {
    applied: applied / 100,
    paid: paid / 100,
    due:
      reservation.status === "cancelled"
        ? 0
        : roundDownToMinorUnit(Math.max(0, applied - paid) / 100, currency),
  };
}

/**
 * The late fees kept from the deposit instead of paid apart, less their
 * refunds: money already received as the deposit, or as the capture of its
 * hold, and no longer to give back. The rows must hold `retainedFromPaymentId`.
 */
export const getLateFeesKeptFromDeposit = (
  payments: readonly SettledPaymentRow[],
  currency?: string,
): number =>
  Math.max(
    0,
    getSettledPaymentAmount(
      payments.filter((row) => row.type !== "late_fee" || row.retainedFromPaymentId),
      "late_fee",
      currency,
    ),
  );
