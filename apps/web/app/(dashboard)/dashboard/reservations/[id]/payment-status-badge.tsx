"use client";

import { getReservationMoneyBadge } from "@/lib/reservations/util.payment-status";

import { MoneyBadge } from "./money-badge";

interface PaymentStatusBadgeProps {
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /**
   * The deposit held, less the damages declared (`getDepositStillToReturn`).
   * Without it, the deposit collected less the deposit returned.
   */
  depositStillToReturn?: number;
  /** A deposit hold the customer's card carries: it stands for the deposit. */
  depositAuthorized?: boolean;
  /** The reservation's status: a request, a quote or a cancelled reservation asks for no money. */
  status?: string;
  className?: string;
  currency?: string;
}

/**
 * The one money badge of a reservation (`getReservationMoneyBadge`), the same
 * in its header and on its payments card.
 */
export function PaymentStatusBadge({
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn = Math.max(0, depositCollected - depositReturned),
  depositAuthorized = false,
  status,
  className,
  currency = "EUR",
}: PaymentStatusBadgeProps) {
  const badge = getReservationMoneyBadge({
    status,
    rentalAmount,
    rentalPaid,
    depositAmount,
    depositCollected,
    depositReturned,
    depositStillToReturn,
    depositAuthorized,
  });
  if (!badge) return null;

  return (
    <MoneyBadge
      badge={badge}
      rentalAmount={rentalAmount}
      rentalPaid={rentalPaid}
      depositAmount={depositAmount}
      depositCollected={depositCollected}
      depositReturned={depositReturned}
      depositStillToReturn={depositStillToReturn}
      depositAuthorized={depositAuthorized}
      currency={currency}
      className={className}
    />
  );
}
