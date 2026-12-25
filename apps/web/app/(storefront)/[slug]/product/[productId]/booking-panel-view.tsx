"use client";
import type { ReactNode, Ref } from "react";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CancellationPolicy } from "@louez/types";
import { Button } from "@louez/ui";
import {
  billedWindowMinutes,
  calculateDurationMinutes,
  isFixedPriceProduct,
  pricingModeToMinutes,
} from "@louez/utils";
import { useStoreTimezone } from "@/contexts/store-context";
import { usePricingNow } from "@/hooks/use-pricing-now";
import { usePeriodLabel } from "@/hooks/use-period-label";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import { BookingAttributeSelects } from "@/components/storefront/product/booking-attribute-selects";
import { ExtrasList } from "@/components/storefront/product/extras-list";
import { PaymentMethodBadges } from "@/components/storefront/product/payment-method-badges";
import { QuantityStepper } from "@/components/storefront/product/quantity-stepper";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import type { ProductPageBooking, ProductPageProduct } from "@/lib/storefront/product-page.loader";
import type { AccessoryLink } from "@/lib/storefront/storefront.types";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";
import { parseStorefrontDecimal } from "@/lib/utils/util.storefront-product-pricing";
import {
  getSeasonalCalendarPricing,
  getSeasonalDurationParts,
} from "@/lib/utils/util.storefront-seasonal-pricing";
import { BookingPeriodField } from "./booking-period-field";
import { ProductSummary, type ProductRatingSummary } from "./product-summary";
import { PriceSummary } from "./price-summary";
import { StickyBookingBar } from "./sticky-booking-bar";
import type { BookingPrice } from "./use-booking-price";

export interface BookingPanelViewProps {
  product: ProductPageProduct;
  booking: ProductPageBooking;
  information: ReactNode;
  period: RentalPeriodValue | null;
  periodRules: RentalPeriodRules;
  /** The product the period picker checks the stock of; the live page only. */
  periodProductId?: string;
  periodFieldRef?: Ref<HTMLDivElement>;
  isPeriodOpen: boolean;
  setIsPeriodOpen: (open: boolean) => void;
  setPeriodOverride: (period: RentalPeriodValue) => void;
  quantity: number;
  maxQuantity: number | null;
  isSelectionUnavailable?: boolean;
  setRequestedQuantity: (quantity: number) => void;
  attributeValues: Record<string, string[]>;
  selectedAttributes: Record<string, string>;
  setSelectedAttributes: (attributes: Record<string, string>) => void;
  selectionHint?: string;
  /** Required accessories shown read-only inside the booking card. */
  accessories: AccessoryLink[];
  /** Optional accessories selected in the complementary section below. */
  selectedOptionalExtras?: AccessoryLink[];
  price: BookingPrice;
  isFirstCheck?: boolean;
  ctaLabel: string;
  isCtaDisabled?: boolean;
  blockedReason?: string | null;
  handleReserve: () => void;
  getCategoryHref?: (href: string) => string;
  ratingSummary?: ProductRatingSummary | null;
  cancellationPolicy?: CancellationPolicy | null;
  /** Store-relative `/contact?...` href when quote requests are available. */
  quoteHref?: string | null;
  /** Show Visa/Mastercard/Apple Pay/Google Pay badges when online payment is active. */
  showPaymentMethods?: boolean;
}

/** Shared booking column; availability, cart writes and analytics stay in its container. */
export const BookingPanelView = ({
  product,
  booking,
  information,
  period,
  periodRules,
  periodProductId,
  periodFieldRef,
  isPeriodOpen,
  setIsPeriodOpen,
  setPeriodOverride,
  quantity,
  maxQuantity,
  isSelectionUnavailable,
  setRequestedQuantity,
  attributeValues,
  selectedAttributes,
  setSelectedAttributes,
  selectionHint,
  accessories,
  selectedOptionalExtras = [],
  price,
  isFirstCheck,
  ctaLabel,
  isCtaDisabled,
  blockedReason,
  handleReserve,
  getCategoryHref,
  ratingSummary,
  cancellationPolicy,
  quoteHref,
  showPaymentMethods = false,
}: BookingPanelViewProps) => {
  const t = useTranslations();
  const formatPeriodLabel = usePeriodLabel();
  const promotionTimezone = useStoreTimezone();
  const promotionNow = usePricingNow();
  const hasAxes = booking.attributeAxes.length > 0;
  const isFixed = isFixedPriceProduct(product);
  const basePer = isFixed
    ? null
    : formatPeriodLabel(
        product.basePeriodMinutes && product.basePeriodMinutes > 0
          ? product.basePeriodMinutes
          : pricingModeToMinutes(product.pricingMode),
      );
  // The length billed: the calendar days when the pickup day is not billed.
  const durationLabel = isFixed
    ? t("storefront.product.fixedPricingLabel")
    : period
      ? getSeasonalDurationParts(
          price.billedWindow
            ? billedWindowMinutes(price.billedWindow)
            : calculateDurationMinutes(period.start, period.end),
        )
          .map((part) => formatPeriodLabel(part, { alwaysShowCount: true }))
          .join(" ")
      : null;

  return (
    <>
      <div className="flex min-w-0 flex-col gap-xxl lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <ProductSummary
          product={product}
          getCategoryHref={getCategoryHref}
          ratingSummary={ratingSummary}
          cancellationPolicy={cancellationPolicy}
          booking={booking}
          seasonalSegments={price.seasonalSegments}
          rentalPrice={
            price.isPriced
              ? (price.promotion?.originalSubtotal ?? price.subtotal) / quantity
              : undefined
          }
          rentalMinutes={period ? calculateDurationMinutes(period.start, period.end) : undefined}
        />
        <div className="flex flex-col gap-xxl corner-xl bg-card p-xl shadow-card sm:p-xxl">
          <BookingPeriodField
            seasonalPricing={getSeasonalCalendarPricing(product, {
              timezone: promotionTimezone,
              now: promotionNow,
            })}
            ref={periodFieldRef}
            value={period}
            onChange={setPeriodOverride}
            open={isPeriodOpen}
            onOpenChange={setIsPeriodOpen}
            rules={periodRules}
            productId={periodProductId}
          />

          {hasAxes ? (
            <BookingAttributeSelects
              axes={booking.attributeAxes}
              values={attributeValues}
              selected={selectedAttributes}
              onChange={setSelectedAttributes}
              hint={selectionHint}
            />
          ) : null}

          <QuantityStepper
            value={quantity}
            max={maxQuantity}
            onChange={setRequestedQuantity}
            disabled={isSelectionUnavailable}
            hint={
              isFirstCheck
                ? t("storefront.product.booking.checking")
                : period && maxQuantity !== null
                  ? t("storefront.product.booking.availableForDates", {
                      count: maxQuantity,
                    })
                  : undefined
            }
          />

          <ExtrasList accessories={accessories} quantity={quantity} />

          {selectedOptionalExtras.length > 0 ? (
            <div className="flex items-center justify-between gap-m corner-l edge-s border-primary/20 bg-primary/5 px-l py-m text-body-s">
              <span className="flex min-w-0 items-center gap-s font-medium text-foreground">
                <Check aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
                <span className="truncate">
                  {t("storefront.product.complementaryAccessories.selectedCount", {
                    count: selectedOptionalExtras.length,
                  })}
                </span>
              </span>
              <a
                href="#complementary-accessories"
                className="shrink-0 font-medium text-primary hover:underline focus-visible:underline focus-visible:outline-none"
              >
                {t("storefront.product.complementaryAccessories.edit")}
              </a>
            </div>
          ) : null}

          <PriceSummary
            price={price}
            seasons={product.seasonalPricings}
            durationLabel={durationLabel}
          />

          <div className="flex flex-col gap-m">
            <div className="hidden flex-col gap-s lg:flex">
              <Button
                data-demo-target="product-reserve"
                size="lg"
                className="w-full"
                onClick={handleReserve}
                disabled={isCtaDisabled}
              >
                {ctaLabel}
              </Button>
              {blockedReason ? (
                <p className="text-body-s text-muted-foreground">{blockedReason}</p>
              ) : null}
            </div>
            {quoteHref ? (
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                render={<StorefrontLink href={quoteHref} />}
              >
                {t("storefront.product.askForQuote")}
              </Button>
            ) : null}
            {showPaymentMethods ? <PaymentMethodBadges className="pt-xs" /> : null}
          </div>
        </div>
        {information}
      </div>

      <StickyBookingBar
        amount={price.isPriced ? price.total : (parseStorefrontDecimal(product.price) ?? 0)}
        per={price.isPriced ? null : basePer}
        label={price.isPriced ? null : isFixed ? t("storefront.product.fixedPricingLabel") : null}
        ctaLabel={ctaLabel}
        onClick={handleReserve}
        disabled={isCtaDisabled}
        blockedReason={blockedReason}
      />
    </>
  );
};
