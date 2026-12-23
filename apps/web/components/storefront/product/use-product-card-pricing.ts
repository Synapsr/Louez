"use client";

import { usePricingNow } from "@/hooks/use-pricing-now";
import {
  useDiscountVisibility,
  useStoreDurationRounding,
  useStoreMaxDiscountPercent,
  useStorePickupDayUnbilled,
  useStoreTimezone,
} from "@/contexts/store-context";

import { useTranslations } from "next-intl";

import type { StorefrontCatalogProduct } from "@/lib/storefront/storefront.types";
import { getDetailedDuration } from "@/lib/utils/duration";
import {
  getDisplayableMaxDiscount,
  getEffectiveDiscountPercent,
} from "@/lib/utils/util.discount-visibility";
import { getStorefrontProductPrice } from "@/lib/utils/util.storefront-product-pricing";
import { getStorefrontPricingSummary } from "@/lib/utils/util.storefront-pricing";

import { usePeriodLabel } from "@/hooks/use-period-label";

import type { ProductCardPeriod } from "./util.product-card";

export interface ProductCardPricing {
  amount: number;
  /** List price to strike through; only when the store advertises the markdown. */
  compareAt: number | null;
  /** Suffix after the slash: base period without dates, rented duration with dates. */
  per: string | null;
  /** Plain suffix, for a forfait. */
  label: string | null;
  /** Whole percent for the promo badge; 0 when nothing is advertised. */
  promoPercent: number;
}

/**
 * What a card prints. Without dates: the base rate and the best discount a
 * longer rental unlocks. With dates: the period total for one unit, priced
 * by the cart's engine, struck through when a visible discount applied.
 * The store's display cap hides anything above it in both cases.
 */
export const useProductCardPricing = (
  product: StorefrontCatalogProduct,
  period?: ProductCardPeriod | null,
): ProductCardPricing => {
  const t = useTranslations();
  const timezone = useStoreTimezone();
  const durationRounding = useStoreDurationRounding();
  const pickupDayUnbilled = useStorePickupDayUnbilled(period?.startDate, period?.endDate);
  const now = usePricingNow();
  const formatPeriodLabel = usePeriodLabel();
  const isDiscountVisible = useDiscountVisibility();
  const maxDiscountPercent = useStoreMaxDiscountPercent();
  const isFixed = product.pricingKind === "fixed";
  const fixedLabel = isFixed ? t("storefront.product.fixedPricingLabel") : null;

  if (!period) {
    const summary = getStorefrontPricingSummary(product, { timezone, now });

    return {
      amount: summary.displayPrice,
      compareAt: isDiscountVisible(summary.maxReductionPercent)
        ? (summary.compareAt ?? null)
        : null,
      per:
        summary.displayPeriodMinutes == null
          ? null
          : formatPeriodLabel(summary.displayPeriodMinutes),
      label: fixedLabel,
      promoPercent: Math.floor(getDisplayableMaxDiscount(summary, maxDiscountPercent)),
    };
  }

  const result = getStorefrontProductPrice({
    timezone,
    durationRounding,
    now,
    product,
    startDate: period.startDate,
    endDate: period.endDate,
    quantity: 1,
    pickupDayUnbilled,
  });
  const percent = getEffectiveDiscountPercent(result);
  const showsDiscount = result.savings > 0 && isDiscountVisible(percent);
  const { days, hours, totalHours } = getDetailedDuration(period.startDate, period.endDate);
  // The days billed when the pickup day is not.
  const durationLabel = result.billedWindow
    ? t("common.days", { count: result.billedWindow.days })
    : days === 0
      ? t("common.hours", { count: totalHours })
      : hours === 0
        ? t("common.days", { count: days })
        : `${t("common.days", { count: days })} ${t("common.hours", { count: hours })}`;

  return {
    amount: result.subtotal,
    compareAt: showsDiscount ? result.originalSubtotal : null,
    per: isFixed ? null : durationLabel,
    label: fixedLabel,
    promoPercent: showsDiscount ? Math.floor(percent) : 0,
  };
};
