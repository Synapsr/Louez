"use client";

import { CircleHelp } from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipPopup } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import type { SeasonalPricingConfig } from "@louez/utils";
import { isDepositHeld } from "@louez/payments/collector";

import { useTranslations } from "next-intl";

import { useStorePickupDayUnbilledRule } from "@/contexts/store-context";
import { Price } from "@/components/storefront/ui/price";
import { BillingDetail } from "@/components/storefront/product/billing-detail";
import { SeasonSwatch } from "@/components/storefront/ui/season-swatch";
import { useOnlineDeposit } from "@/contexts/store-context";
import {
  getSeasonToneMap,
  getSeasonalPriceShares,
} from "@/lib/utils/util.storefront-seasonal-pricing";

import type { BookingPrice } from "./use-booking-price";

interface PriceSummaryProps {
  price: BookingPrice;
  /** The product's seasons, so the price split matches the calendar colours. */
  seasons?: SeasonalPricingConfig[];
  /** Rented duration ("3 jours") or "Forfait", shown next to the subtotal. */
  durationLabel: string | null;
}

/**
 * What the cart will show for this selection: subtotal, the discount that
 * applied, each extra, the total — and the deposit on its own line, since
 * it is a hold on the card and never part of the total.
 */
export const PriceSummary = ({ price, seasons, durationLabel }: PriceSummaryProps) => {
  const t = useTranslations("storefront.product");
  const ts = useTranslations("storefront.seasonalPricing");
  const tCart = useTranslations("storefront.cart");
  const onlineDeposit = useOnlineDeposit();
  const pickupDayUnbilledRule = useStorePickupDayUnbilledRule();

  if (!price.isPriced) {
    return null;
  }

  // Several seasons split the subtotal: they read as its detail lines rather
  // than as a block of their own, so the card keeps one column of amounts.
  const shares = getSeasonalPriceShares(price.seasonalSegments ?? [], getSeasonToneMap(seasons));

  return (
    <div className="flex flex-col gap-l">
      <DescriptionList>
        <DescriptionItem>
          <DescriptionTerm>
            {t("subtotal")}
            {durationLabel ? ` · ${durationLabel}` : null}
            <BillingDetail detail={price.billingDetail} className="mt-xs" />
            {price.billedWindow && pickupDayUnbilledRule ? (
              <span
                className="mt-xs block text-body-s text-muted-foreground"
                data-slot="pickup-day-unbilled"
              >
                {t("booking.pickupDayUnbilled", { time: pickupDayUnbilledRule.cutoffTime })}
              </span>
            ) : null}
          </DescriptionTerm>
          <DescriptionDetails>
            <Price
              amount={price.subtotal}
              compareAt={price.discountPercent !== null ? price.originalSubtotal : null}
              size="sm"
            />
          </DescriptionDetails>
        </DescriptionItem>
        {shares.length > 1
          ? shares.map((share) => (
              <DescriptionItem key={share.id}>
                <DescriptionTerm className="flex min-w-0 items-center gap-m text-body-s">
                  <SeasonSwatch toneIndex={share.toneIndex} />
                  <span className="truncate">{share.name ?? ts("baseSeason")}</span>
                </DescriptionTerm>
                <DescriptionDetails className="text-body-s">
                  <Price amount={share.subtotal} size="sm" className="text-muted-foreground" />
                </DescriptionDetails>
              </DescriptionItem>
            ))
          : null}
        {price.discountPercent !== null ? (
          <DescriptionItem>
            <DescriptionTerm className="text-success">
              {t("tieredPricing.discountApplied", { percent: price.discountPercent })}
            </DescriptionTerm>
            <DescriptionDetails className="inline-flex items-baseline gap-xxs text-success">
              −
              <Price
                amount={price.originalSubtotal - price.subtotal}
                size="sm"
                className="text-success"
              />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
        {price.extras.map((extra) => (
          <DescriptionItem key={extra.id}>
            <DescriptionTerm className="min-w-0 truncate">
              {extra.name}
              {extra.quantity > 1 ? ` ×${extra.quantity}` : null}
            </DescriptionTerm>
            <DescriptionDetails>
              <Price amount={extra.amount} size="sm" showFreeBadge />
            </DescriptionDetails>
          </DescriptionItem>
        ))}
        <DescriptionItem emphasis="total">
          <DescriptionTerm className="text-body-l">{t("total")}</DescriptionTerm>
          <DescriptionDetails>
            <Price amount={price.total} size="lg" tone="primary" />
          </DescriptionDetails>
        </DescriptionItem>
        {price.deposit > 0 ? (
          <DescriptionItem>
            <DescriptionTerm className="inline-flex items-center gap-xs">
              {t("booking.depositHold")}
              <Tooltip>
                <TooltipTrigger
                  aria-label={t("booking.depositHold")}
                  className="inline-flex size-6 items-center justify-center corner-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                </TooltipTrigger>
                <TooltipPopup className="max-w-64">
                  {onlineDeposit === "imprint"
                    ? t("booking.depositImprint")
                    : isDepositHeld(onlineDeposit)
                      ? t("booking.depositNotCharged")
                      : tCart("depositNote")}
                </TooltipPopup>
              </Tooltip>
            </DescriptionTerm>
            <DescriptionDetails>
              <Price amount={price.deposit} size="sm" className="text-muted-foreground" />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
      </DescriptionList>
    </div>
  );
};
