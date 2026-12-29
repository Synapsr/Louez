"use client";

import { ExternalLinkIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { AccountCard } from "@/components/storefront/account/account-card";
import { useFormatMoney } from "@/hooks/use-format-money";
import type { PaymentInstructionsView } from "@/lib/reservations/util.payment-instructions";

interface PaymentInstructionsCardProps {
  instructions: PaymentInstructionsView;
  reservationNumber: string;
  storeName: string;
}

/**
 * How to pay the store outside online payment, in its own words, while something is left
 * to pay. The button names the site it opens, which is not Louez's; a request waiting for
 * its answer has no button, as nothing is paid before the store accepts it.
 */
export const PaymentInstructionsCard = ({
  instructions,
  reservationNumber,
  storeName,
}: PaymentInstructionsCardProps) => {
  const t = useTranslations("storefront.paymentInstructions");
  const formatMoney = useFormatMoney();
  const { text, link, due, currency, onceAccepted } = instructions;

  return (
    <AccountCard title={t("title", { amount: formatMoney(due, { currency }) })}>
      <div className="flex flex-col gap-l text-body-m">
        {onceAccepted ? <p>{t("onceAccepted", { name: storeName })}</p> : null}
        {text ? <p className="whitespace-pre-line wrap-break-word">{text}</p> : null}
        {onceAccepted && link ? <p>{t("payOn", { site: link.site })}</p> : null}
        {onceAccepted ? null : (
          <p className="text-muted-foreground">
            {t.rich("reference", {
              number: reservationNumber,
              v: (chunks) => (
                <span className="font-medium whitespace-nowrap text-foreground">{chunks}</span>
              ),
            })}
          </p>
        )}
      </div>
      {!onceAccepted && link ? (
        <Button
          size="xl"
          variant="outline"
          className="h-12 w-full sm:w-auto sm:self-start lg:h-10"
          render={<a href={link.url} target="_blank" rel="noopener noreferrer" />}
        >
          {t("payOn", { site: link.site })}
          <ExternalLinkIcon data-slot="icon" />
        </Button>
      ) : null}
    </AccountCard>
  );
};
