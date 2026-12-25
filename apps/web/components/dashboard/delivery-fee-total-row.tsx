"use client";

import { useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { DeliveryFeeEditor } from "@/components/dashboard/delivery-fee-editor";
import { useFormatLocale } from "@/hooks/use-format-locale";

interface DeliveryFeeTotalRowProps {
  /** Both legs together, as the reservation will be saved. */
  fee: number;
  /** The store set it by hand. */
  isManual: boolean;
  /** What the store's rates ask for the legs as they are now. */
  automaticFee: number;
  /** The store includes its deliveries: nothing is asked, unless set by hand. */
  isIncluded: boolean;
  /** The reservation's currency. */
  currency: string;
  /** Sets the fee by hand; null leaves it to the store's rates. Absent: it cannot be changed. */
  onManualFeeChange?: (fee: number | null) => void;
}

/**
 * What a reservation's delivery costs in all, in its creation and its edit,
 * the pencil opening the same popover as a line's price. Set by hand, it says
 * so, and what the rates would ask: on hover, and in the popover for a touch
 * screen.
 */
export const DeliveryFeeTotalRow = ({
  fee,
  isManual,
  automaticFee,
  isIncluded,
  currency,
  onManualFeeChange,
}: DeliveryFeeTotalRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { intl: formatLocale } = useFormatLocale();
  const isFree = fee === 0;
  const automaticFeeNote = t("deliveryFeeOverride.automatic", {
    amount: formatCurrency(automaticFee, currency, formatLocale),
  });
  const amount = (
    <span className={cn("font-heavy tabular-nums", isFree && "text-reservation-confirmed-text")}>
      {isIncluded && !isManual
        ? t("included")
        : isFree
          ? t("free")
          : formatCurrency(fee, currency, formatLocale)}
    </span>
  );

  return (
    <div
      data-attr="reservation-delivery-fee-total"
      className="flex items-center justify-between gap-l corner-m bg-muted px-l py-m text-body-m"
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-s gap-y-xxs">
        <span className="font-medium">{t("totalDeliveryFee")}</span>
        {isManual && (
          <Tooltip>
            <TooltipTrigger
              tabIndex={0}
              render={
                <Badge
                  variant="tertiary"
                  size="xs"
                  className="shrink-0 cursor-help outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
                />
              }
            >
              {t("deliveryFeeOverride.edited")}
            </TooltipTrigger>
            <TooltipContent>{automaticFeeNote}</TooltipContent>
          </Tooltip>
        )}
      </span>
      {onManualFeeChange ? (
        <DeliveryFeeEditor
          fee={fee}
          automaticFeeNote={isManual ? automaticFeeNote : null}
          currency={currency}
          onManualFeeChange={onManualFeeChange}
        >
          {amount}
        </DeliveryFeeEditor>
      ) : (
        amount
      )}
    </div>
  );
};
