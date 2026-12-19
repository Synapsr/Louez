"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { AlertCircleIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle, Button } from "@louez/ui";

import { useReservationMoney } from "./use-reservation-money";
import type { StripeBalanceVerdict } from "./util.stripe-refund";

interface StripeRefundBalanceBlockProps {
  verdict: Extract<StripeBalanceVerdict, { state: "blocked" }>;
  currency: string;
  disabled: boolean;
  /** Puts the balance available in the amount, to refund that instead, as any amount. */
  onRefundAvailable: (amount: string) => void;
  /** The block shown past the balance, for `amount` past `available`: on each new amount. */
  onShown: (amount: string, available: string) => void;
  /**
   * The store's own Stripe account, offered past the balance to a member who may move the
   * store to it (payment settings); null when it is not offered.
   */
  accountMigration: {
    /** The offer shown. */
    onShown: () => void;
    /** The person went to take it. */
    onOpen: () => void;
  } | null;
}

/** Where the store moves to its own Stripe account. */
const PAYMENT_SETTINGS_PATH = "/dashboard/settings/payments";

/**
 * A refund the platform would have to advance, on a store whose negative balance it covers
 * (an Express or Custom account): it cannot be sent. Past the balance, it says so, offers
 * to refund the balance available instead when there is some (the amount is then the
 * person's to send, through the summary as any other), and, to a member who may, the move
 * to the store's own Stripe account, in the payment settings: the payments it takes then
 * are no longer held to the balance, while this one stays on the account it was taken on,
 * its refund coming out of that account's balance. Without the balance, it asks to try
 * again in a moment, as the refund's own refusal does.
 */
export const StripeRefundBalanceBlock = ({
  verdict,
  currency,
  disabled,
  onRefundAvailable,
  onShown,
  accountMigration,
}: StripeRefundBalanceBlockProps) => {
  const t = useTranslations("dashboard.reservations.payment.stripeRefund");
  const tMigration = useTranslations("dashboard.stripeAccountMigration");
  const money = useReservationMoney(currency);
  const pastAmount = verdict.reason === "exceeds" ? verdict.amount : null;
  const pastAvailable = verdict.reason === "exceeds" ? verdict.available : null;
  const onMigrationShown = verdict.reason === "exceeds" ? accountMigration?.onShown : undefined;

  useEffect(() => {
    if (pastAmount !== null && pastAvailable !== null) onShown(pastAmount, pastAvailable);
  }, [pastAmount, pastAvailable, onShown]);

  useEffect(() => {
    onMigrationShown?.();
  }, [onMigrationShown]);

  if (verdict.reason === "unavailable") {
    return (
      <Alert variant="error">
        <AlertCircleIcon />
        <AlertDescription>{t("errors.balanceUnavailable")}</AlertDescription>
      </Alert>
    );
  }

  const { refundNow } = verdict;
  return (
    <Alert variant="error">
      <AlertCircleIcon />
      <AlertTitle>{t("balanceBlock.title")}</AlertTitle>
      <AlertDescription>
        <p>
          {t("balanceBlock.description", {
            available: money(verdict.available),
            amount: money(verdict.amount),
          })}
        </p>
        {accountMigration && <p>{t("balanceBlock.accountMigration")}</p>}
        <div className="flex flex-wrap items-center gap-m">
          {refundNow !== null && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => onRefundAvailable(refundNow)}
            >
              {t("balanceBlock.refundAvailable", { available: money(refundNow) })}
            </Button>
          )}
          {accountMigration && (
            <Button
              size="sm"
              variant="link"
              className="h-auto px-zero whitespace-normal text-start"
              render={<Link href={PAYMENT_SETTINGS_PATH} onClick={accountMigration.onOpen} />}
            >
              {tMigration("start")}
            </Button>
          )}
        </div>
      </AlertDescription>
    </Alert>
  );
};
