"use client";

import { useTranslations } from "next-intl";

import type { CancellationPolicy } from "@louez/types";
import { Badge } from "@louez/ui";
import {
  applyProductPromotion,
  getProductDeliveryBadge,
  isFixedPriceProduct,
  pricingModeToMinutes,
  type PricingSegment,
} from "@louez/utils";

import { GoogleRatingPill } from "@/components/storefront/home/google-rating-pill";
import { ProductDeliveryBadge } from "@/components/storefront/product/product-delivery-badge";
import { CancellationPolicyNotice } from "@/components/storefront/ui/cancellation-policy-notice";
import { CategoryPill } from "@/components/storefront/ui/category-pill";
import { Price } from "@/components/storefront/ui/price";
import { SectionHeader } from "@/components/storefront/ui/section-header";

import type { ProductPageBooking, ProductPageProduct } from "@/lib/storefront/product-page.loader";
import { getSeasonalHeadline } from "@/lib/utils/util.storefront-seasonal-pricing";
import { usePricingNow } from "@/hooks/use-pricing-now";
import {
  useDiscountVisibility,
  useStoreDeliveryAvailability,
  useStoreTimezone,
} from "@/contexts/store-context";

import { usePeriodLabel } from "@/hooks/use-period-label";
import {
  buildCategoryBrowseHref,
  getCategoryToken,
} from "@/lib/utils/util.category-browse-entries";

export interface ProductRatingSummary {
  rating: number;
  reviewCount: number | null;
  href: string | null;
}

interface ProductSummaryProps {
  product: ProductPageProduct;
  getCategoryHref?: (href: string) => string;
  ratingSummary?: ProductRatingSummary | null;
  cancellationPolicy?: CancellationPolicy | null;
  seasonalSegments?: PricingSegment[];
  rentalPrice?: number;
  /** Length of the selected period, to average a rate across seasons. */
  rentalMinutes?: number;
  booking: Pick<ProductPageBooking, "isAvailable" | "unavailableReason" | "maxQuantity">;
}

/** Category, title, base rate, stock: what a visitor reads first. */
export const ProductSummary = ({
  product,
  getCategoryHref,
  ratingSummary,
  cancellationPolicy,
  booking,
  seasonalSegments,
  rentalPrice,
  rentalMinutes,
}: ProductSummaryProps) => {
  const t = useTranslations("storefront.product");
  const formatPeriodLabel = usePeriodLabel();
  const ts = useTranslations("storefront.seasonalPricing");
  const timezone = useStoreTimezone();
  const now = usePricingNow();
  const isDiscountVisible = useDiscountVisibility();
  const deliveryAvailability = useStoreDeliveryAvailability();
  const headline = getSeasonalHeadline(product, seasonalSegments, rentalPrice, {
    timezone,
    rentalMinutes,
  });
  const offer = applyProductPromotion(headline.amount, product.promotion, timezone, now);
  const showsOffer = offer.promotion && isDiscountVisible(offer.promotion.percentage);
  const isFixed = isFixedPriceProduct(product);
  const per = isFixed
    ? null
    : formatPeriodLabel(
        product.basePeriodMinutes && product.basePeriodMinutes > 0
          ? product.basePeriodMinutes
          : pricingModeToMinutes(product.pricingMode),
      );

  return (
    <div className="flex flex-col gap-l">
      {product.category || ratingSummary ? (
        <div className="flex flex-wrap items-center gap-s">
          {product.category ? (
            <CategoryPill
              size="sm"
              href={
                getCategoryHref?.(buildCategoryBrowseHref(getCategoryToken(product.category))) ??
                buildCategoryBrowseHref(getCategoryToken(product.category))
              }
            >
              {product.category.name}
            </CategoryPill>
          ) : null}
          {ratingSummary ? (
            <GoogleRatingPill
              rating={ratingSummary.rating}
              reviewCount={ratingSummary.reviewCount}
              href={ratingSummary.href}
              className="h-7 edge-s bg-card px-l text-body-s pointer-coarse:h-9"
            />
          ) : null}
        </div>
      ) : null}
      <SectionHeader level="h1" title={product.name} className="mb-zero sm:mb-zero" />
      <div className="flex flex-wrap items-baseline gap-x-l gap-y-xs">
        {headline.mode === "from" ? (
          <span className="text-body-m text-muted-foreground">{ts("from")}</span>
        ) : null}
        <Price
          amount={offer.subtotal}
          compareAt={showsOffer ? headline.amount : null}
          per={per}
          label={isFixed ? t("fixedPricingLabel") : null}
          size="xl"
          showFreeBadge
        />
        {showsOffer && <Badge variant="promo">−{offer.promotion?.percentage}%</Badge>}
      </div>
      <CancellationPolicyNotice policy={cancellationPolicy} variant="badge" className="w-fit" />
      {headline.mode === "season" ? (
        <p className="text-body-m text-muted-foreground">
          {headline.seasonName ?? ts("baseSeason")}
        </p>
      ) : headline.mode === "period" ? (
        <p className="text-body-m text-muted-foreground">{ts("averageRate")}</p>
      ) : null}
      {getProductDeliveryBadge(product.deliveryMode, deliveryAvailability) ? (
        <div>
          <ProductDeliveryBadge deliveryMode={product.deliveryMode} />
        </div>
      ) : null}
      {!booking.isAvailable ? (
        <div>
          <Badge variant="failed">
            {t(`unavailableReason.${booking.unavailableReason ?? "unavailable"}`)}
          </Badge>
        </div>
      ) : null}
    </div>
  );
};
