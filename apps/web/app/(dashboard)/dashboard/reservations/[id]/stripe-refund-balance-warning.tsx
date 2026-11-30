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
  /** The platform covers a negative balance until Stripe debits the store's bank account. */
  platformAdvancesNegativeBalance: boolean;
  confirmed: boolean;
  disabled: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
}

/**
 * A refund past the store's Stripe balance: what Stripe will debit from its bank account,
 * and who covers it meanwhile, then a box the person ticks to send it anyway. It never
 * blocks the refund: it asks for a confirmation of the amount shown.
 */
export const StripeRefundBalanceWarning = ({
  check,
  available,
  currency,
  platformAdvancesNegativeBalance,
  confirmed,
  disabled,
  onConfirmedChange,
}: StripeRefundBalanceWarningProps) => {
  const t = useTranslations("dashboard.reservations.payment.stripeRefund.balanceWarning");
  const money = useReservationMoney(currency);
  const who = platformAdvancesNegativeBalance ? "platform" : "standard";
  const message = check.alreadyNegative
    ? t(`${who}Negative`, {
        available: money(available),
        deficit: money(decimalOfMinor(check.deficitMinor, currency)),
      })
    : t(who, {
        available: money(available),
        shortfall: money(decimalOfMinor(check.shortfallMinor, currency)),
      });

  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertDescription>
        <p>{message}</p>
        <div className="mt-2 flex items-start gap-2">
          <Checkbox
            id="stripe-refund-balance-confirm"
            className="mt-0.5"
            checked={confirmed}
            disabled={disabled}
            onCheckedChange={(checked) => onConfirmedChange(checked === true)}
          />
          <Label
            htmlFor="stripe-refund-balance-confirm"
            className="cursor-pointer text-sm font-normal"
          >
            {t("confirm")}
          </Label>
        </div>
      </AlertDescription>
    </Alert>
  );
};
