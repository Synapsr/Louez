"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

import { currencyMinorOf } from "@louez/api/services/payment-amount";

import {
  type StripeRefundBalanceBlockedOutcome,
  captureStripeRefundBalanceBlocked,
} from "@/lib/product-analytics/reservation-analytics-client";

/**
 * One opening of the refund dialog, as `stripe_refund_balance_blocked` counts it
 * (docs/analytics/reservations.md): whether it blocked an amount past the Stripe balance of
 * an account the platform covers, the first amount and balance it blocked, and what the
 * person did about it. The balance refunded instead outranks the support, which outranks
 * neither (`closed`), whatever their order. One event at most, once the dialog is gone; a
 * dialog that blocked nothing, or only for a balance Stripe did not tell, sends none.
 */
export const useStripeRefundBalanceBlocked = ({
  reservationId,
  reservationStatus,
  currency,
}: {
  reservationId: string;
  reservationStatus: string;
  currency: string;
}) => {
  const blocked = useRef<{ requestedMinor: number; availableMinor: number } | null>(null);
  const outcome = useRef<StripeRefundBalanceBlockedOutcome>("closed");
  const sent = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // React's strict mode unmounts and mounts again at once in development: only a
      // dialog still gone a moment later is closed.
      setTimeout(() => {
        const first = blocked.current;
        if (mounted.current || sent.current || !first) return;
        sent.current = true;
        captureStripeRefundBalanceBlocked({
          reservationId,
          reservationStatus,
          currency,
          requestedMinor: first.requestedMinor,
          availableMinor: first.availableMinor,
          outcome: outcome.current,
        });
      }, 0);
    };
  }, [reservationId, reservationStatus, currency]);

  /** The block shown for `amount` past `available` (the currency's decimals); the first one counts. */
  const shown = useCallback(
    (amount: string, available: string) => {
      blocked.current ??= {
        requestedMinor: currencyMinorOf(amount, currency),
        availableMinor: currencyMinorOf(available, currency),
      };
    },
    [currency],
  );

  return useMemo(
    () => ({
      shown,
      refundedAvailable: () => {
        outcome.current = "partial_refund";
      },
      contactedSupport: () => {
        if (outcome.current === "closed") outcome.current = "support_contacted";
      },
    }),
    [shown],
  );
};
