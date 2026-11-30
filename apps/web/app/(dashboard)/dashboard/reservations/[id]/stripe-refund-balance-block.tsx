"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import Gleap from "gleap";
import { AlertCircleIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle, Button } from "@louez/ui";

import { usePublicEnv } from "@/components/shared/public-env-provider";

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
  /** The person asked the support for their own Stripe account. */
  onContactSupport: () => void;
}

/**
 * A refund the platform would have to advance, on a store whose negative balance it covers
 * (an Express or Custom account): it cannot be sent. Past the balance, it says so, offers
 * to refund the balance available instead when there is some (the amount is then the
 * person's to send, through the summary as any other), and the support, to move to the
 * store's own Stripe account: the in-app chat where this instance has one, else the
 * sentence alone. Without the balance, it asks to try again in a moment, as the refund's
 * own refusal does.
 */
export const StripeRefundBalanceBlock = ({
  verdict,
  currency,
  disabled,
  onRefundAvailable,
  onShown,
  onContactSupport,
}: StripeRefundBalanceBlockProps) => {
  const t = useTranslations("dashboard.reservations.payment.stripeRefund");
  const money = useReservationMoney(currency);
  const { NEXT_PUBLIC_GLEAP_API_KEY: gleapApiKey } = usePublicEnv();
  const pastAmount = verdict.reason === "exceeds" ? verdict.amount : null;
  const pastAvailable = verdict.reason === "exceeds" ? verdict.available : null;

  useEffect(() => {
    if (pastAmount !== null && pastAvailable !== null) onShown(pastAmount, pastAvailable);
  }, [pastAmount, pastAvailable, onShown]);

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
        <div className="flex flex-wrap items-center gap-2">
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
          {gleapApiKey ? (
            <Button
              type="button"
              size="sm"
              variant="link"
              className="h-auto px-0 whitespace-normal text-start"
              onClick={() => {
                onContactSupport();
                Gleap.open();
              }}
            >
              {t("balanceBlock.contactSupport")}
            </Button>
          ) : (
            <p>{t("balanceBlock.contactSupport")}</p>
          )}
        </div>
      </AlertDescription>
    </Alert>
  );
};
