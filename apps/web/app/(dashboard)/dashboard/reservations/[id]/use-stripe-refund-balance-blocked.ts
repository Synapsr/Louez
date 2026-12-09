"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

import { currencyMinorOf } from "@louez/api/services/payment-amount";

import { useStore } from "@/contexts/store-context";
import {
  type StripeRefundBalanceBlockedOutcome,
  captureStripeRefundBalanceBlocked,
} from "@/lib/product-analytics/reservation-analytics-client";
import { captureStripeAccountMigrationPromptViewed } from "@/lib/product-analytics/stripe-account-migration-client";

/**
 * One opening of the refund dialog, as `stripe_refund_balance_blocked` counts it
 * (docs/analytics/reservations.md): whether it blocked an amount past the Stripe balance of
 * an account the platform covers, the first amount and balance it blocked, and what the
 * person did about it. The balance refunded instead outranks the move to the store's own
 * Stripe account, which outranks neither (`closed`), whatever their order. One event at
 * most, once the dialog is gone; a dialog that blocked nothing, or only for a balance
 * Stripe did not tell, sends none. The offer of the store's own account, shown past the
 * balance, counts as viewed once per opening
 * (`stripe_account_migration_prompt_viewed`, `refund_block`).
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
  const { storeId } = useStore();
  const blocked = useRef<{ requestedMinor: number; availableMinor: number } | null>(null);
  const outcome = useRef<StripeRefundBalanceBlockedOutcome>("closed");
  const sent = useRef(false);
  const mounted = useRef(false);
  const migrationCounted = useRef(false);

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
      /** The offer of the store's own Stripe account shown past the balance. */
      migrationOffered: () => {
        if (migrationCounted.current) return;
        migrationCounted.current = true;
        captureStripeAccountMigrationPromptViewed({ storeId, surface: "refund_block" });
      },
      /** The person went to the payment settings to move to the store's own account. */
      migrationOpened: () => {
        if (outcome.current === "closed") outcome.current = "account_migration_opened";
      },
    }),
    [shown, storeId],
  );
};
