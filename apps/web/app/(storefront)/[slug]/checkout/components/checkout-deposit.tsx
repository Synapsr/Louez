"use client";

import { CircleHelp } from "lucide-react";
import { useTranslations } from "next-intl";

import { Tooltip, TooltipPopup, TooltipTrigger } from "@louez/ui";

import { Price } from "@/components/storefront/ui/price";
import { useCardDeposits, useOnlineDeposit } from "@/contexts/store-context";
import { useFormatMoney } from "@/hooks/use-format-money";

import type { ReservationMode } from "../checkout.types";

export const CheckoutDeposit = ({
  amount,
  reservationMode,
}: {
  amount: number;
  reservationMode: ReservationMode;
}) => {
  const t = useTranslations("storefront.checkout");
  const tCart = useTranslations("storefront.cart");
  const formatMoney = useFormatMoney();
  const cardDeposits = useCardDeposits();
  const onlineDeposit = useOnlineDeposit();
  const label = cardDeposits ? t("depositLabel") : tCart("deposit");

  return (
    <div className="flex items-center justify-between gap-l text-body-m">
      <span className="inline-flex items-center gap-xs text-muted-foreground">
        {label}
        <Tooltip>
          <TooltipTrigger
            data-demo-target="checkout-deposit-help"
            type="button"
            aria-label={label}
            className="inline-flex size-6 items-center justify-center corner-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CircleHelp aria-hidden="true" className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup className="max-w-64">
            {reservationMode === "payment" && onlineDeposit === "saved_card"
              ? t("depositAuthorizationInfo")
              : onlineDeposit === "hold"
                ? t("depositHoldInfo", { amount: formatMoney(amount) })
                : onlineDeposit === "imprint"
                  ? t("depositImprintInfo", { amount: formatMoney(amount) })
                  : `${t("depositInfo", { amount: formatMoney(amount) })} ${tCart("depositNote")}`}
          </TooltipPopup>
        </Tooltip>
      </span>
      <Price amount={amount} size="sm" className="shrink-0" />
    </div>
  );
};
