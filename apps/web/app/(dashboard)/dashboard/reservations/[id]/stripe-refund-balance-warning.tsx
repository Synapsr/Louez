"use client";

import { useTranslations } from "next-intl";
import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, Checkbox, Label } from "@louez/ui";
import { decimalOfMinor } from "@louez/api/services/payment-amount";

import { useReservationMoney } from "./use-reservation-money";
import type { StripeBalanceCheck } from "./util.stripe-refund";

interface StripeRefundBalanceWarningProps {
  check: Extract<StripeBalanceCheck, { exceeds: true }>;
  /** The store's Stripe balance available in the payment's currency, as the preview gives it. */
  available: string;
  currency: string;
  confirmed: boolean;
  disabled: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
}

/**
 * A refund past the Stripe balance of a store whose negative balance Stripe recovers from
 * it directly (a Standard account): what Stripe will debit from its bank account, then a
 * box the person ticks to send it anyway. It never blocks the refund: it asks for a
 * confirmation of the amount shown. An account the platform covers is blocked instead
 * (`StripeRefundBalanceBlock`).
 */
export const StripeRefundBalanceWarning = ({
  check,
  available,
  currency,
  confirmed,
  disabled,
  onConfirmedChange,
}: StripeRefundBalanceWarningProps) => {
  const t = useTranslations("dashboard.reservations.payment.stripeRefund.balanceWarning");
  const money = useReservationMoney(currency);
  const message = check.alreadyNegative
    ? t("standardNegative", {
        available: money(available),
        deficit: money(decimalOfMinor(check.deficitMinor, currency)),
      })
    : t("standard", {
        available: money(available),
        shortfall: money(decimalOfMinor(check.shortfallMinor, currency)),
      });

  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertDescription>
        <p>{message}</p>
        <div className="flex items-start gap-m">
          <Checkbox
            id="stripe-refund-balance-confirm"
            className="mt-xxs"
            checked={confirmed}
            disabled={disabled}
            onCheckedChange={(checked) => onConfirmedChange(checked === true)}
          />
          {/* The label in ink: it is the person's answer, not the alert's text. */}
          <Label
            htmlFor="stripe-refund-balance-confirm"
            className="cursor-pointer text-body-m font-normal text-foreground"
          >
            {t("confirm")}
          </Label>
        </div>
      </AlertDescription>
    </Alert>
  );
};
