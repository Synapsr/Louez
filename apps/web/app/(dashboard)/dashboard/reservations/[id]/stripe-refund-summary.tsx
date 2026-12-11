"use client";

import { useTranslations } from "next-intl";

import type { PreviewRefundOutput } from "@louez/api/contracts/stripe-refunds";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import { useReservationMoney } from "./use-reservation-money";
import { cardBrandLabel, paymentTypeKey } from "./util.stripe-refund";

interface StripeRefundSummaryProps {
  preview: PreviewRefundOutput;
  customerName: string;
  /** The amount about to be refunded, once it is valid; null while it is not. */
  amount: string | null;
  /** What stays refundable after this refund, once the amount is valid. */
  remainingAfter: string | null;
}

/**
 * What a person reads before refunding a payment taken online: the facts an agent's
 * approval page shows for the same refund (the amount and where it goes, the payment,
 * what was refunded and stays refundable, Stripe's balance), and what follows from it,
 * with the store's Stripe balance available in the payment's currency when Stripe told it.
 */
export const StripeRefundSummary = ({
  preview,
  customerName,
  amount,
  remainingAfter,
}: StripeRefundSummaryProps) => {
  const t = useTranslations("dashboard.reservations.payment");
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();
  const money = useReservationMoney(preview.currency);
  const shown = amount === null ? "—" : money(amount);
  // The balance as Stripe told it; none when it did not.
  const available = preview.stripeBalance?.available ?? null;

  return (
    <div className="space-y-l corner-m edge-s bg-muted p-l text-body-m">
      <p className="font-medium">{t("stripeRefund.summary.title")}</p>
      <DescriptionList>
        <DescriptionItem>
          <DescriptionTerm>{t("stripeRefund.summary.amount")}</DescriptionTerm>
          <DescriptionDetails className="font-data">{shown}</DescriptionDetails>
        </DescriptionItem>
        <DescriptionItem>
          <DescriptionTerm>{t("stripeRefund.summary.to")}</DescriptionTerm>
          <DescriptionDetails>
            {preview.card
              ? t("stripeRefund.summary.card", {
                  brand: cardBrandLabel(preview.card.brand),
                  last4: preview.card.last4,
                })
              : t("stripeRefund.summary.payer")}
          </DescriptionDetails>
        </DescriptionItem>
        <DescriptionItem>
          <DescriptionTerm>{t("stripeRefund.summary.payment")}</DescriptionTerm>
          <DescriptionDetails>
            {t("stripeRefund.summary.paymentValue", {
              type: t(`types.${paymentTypeKey(preview.type)}`),
              amount: money(preview.paid),
              date: formatStoreDate(preview.paidAt, timezone, "TIMESTAMP", formatLocale),
            })}
          </DescriptionDetails>
        </DescriptionItem>
        <DescriptionItem>
          <DescriptionTerm>{t("stripeRefund.summary.reservation")}</DescriptionTerm>
          <DescriptionDetails>
            {t("stripeRefund.summary.reservationValue", {
              number: preview.number,
              customer: customerName,
            })}
          </DescriptionDetails>
        </DescriptionItem>
        <DescriptionItem>
          <DescriptionTerm>{t("stripeRefund.summary.alreadyRefunded")}</DescriptionTerm>
          <DescriptionDetails className="font-data">{money(preview.refunded)}</DescriptionDetails>
        </DescriptionItem>
        {Number(preview.inFlight) > 0 && (
          <DescriptionItem>
            <DescriptionTerm>{t("stripeRefund.summary.inFlight")}</DescriptionTerm>
            <DescriptionDetails className="font-data">{money(preview.inFlight)}</DescriptionDetails>
          </DescriptionItem>
        )}
        <DescriptionItem>
          <DescriptionTerm>{t("stripeRefund.summary.remainingAfter")}</DescriptionTerm>
          <DescriptionDetails className="font-data">
            {remainingAfter === null ? "—" : money(remainingAfter)}
          </DescriptionDetails>
        </DescriptionItem>
        {available !== null && (
          <DescriptionItem>
            <DescriptionTerm>{t("stripeRefund.summary.stripeBalance")}</DescriptionTerm>
            <DescriptionDetails className="font-data">{money(available)}</DescriptionDetails>
          </DescriptionItem>
        )}
      </DescriptionList>
      <ul className="list-disc space-y-xs ps-xl text-muted-foreground">
        <li>{t("stripeRefund.summary.balance")}</li>
        <li>{t("stripeRefund.summary.noMessage")}</li>
        <li>{t("stripeRefund.summary.final")}</li>
        {preview.creditNote && <li>{t("stripeRefund.summary.creditNote")}</li>}
      </ul>
    </div>
  );
};
