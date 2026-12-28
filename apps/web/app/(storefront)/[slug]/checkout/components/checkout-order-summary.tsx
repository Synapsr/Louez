"use client";

import { CalendarDays, Star } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CancellationPolicy, TaxSettings } from "@louez/types";
import { Button, cardVariants, Separator } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { cn, isFixedPriceProduct } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { PaymentMethodBadges } from "@/components/storefront/product/payment-method-badges";
import { CancellationPolicyNotice } from "@/components/storefront/ui/cancellation-policy-notice";
import { InsuredProductShield } from "@/components/storefront/ui/insured-product-shield";
import { SeasonalPriceBreakdown } from "@/components/storefront/product/seasonal-price-breakdown";
import { BillingDetail } from "@/components/storefront/product/billing-detail";
import { getStorefrontBillingDetail } from "@/lib/utils/util.storefront-product-pricing";
import { Price } from "@/components/storefront/ui/price";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import type { CartItem } from "@/contexts/cart-context";
import { useDiscountVisibility, useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import { calculateCartItemPrice, cartBilledWindow } from "@/lib/utils/cart-pricing";
import { groupCartLinesByParent } from "@/lib/utils/cart-required-accessories";
import { getDetailedDuration } from "@/lib/utils/duration";
import { getEffectiveDiscountPercent } from "@/lib/utils/util.discount-visibility";

import type {
  CheckoutGoogleRating,
  CheckoutPromo,
  CheckoutTulipInsurance,
  LineResolutionState,
  ReservationMode,
  TulipQuotePreview,
} from "../checkout.types";
import { CheckoutDeposit } from "./checkout-deposit";
import { CheckoutLateFee } from "./checkout-late-fee";
import type { CheckoutTotals } from "../util.checkout-totals";
import { getCheckoutInsuranceState } from "../util.checkout-insurance";
import { shouldShowCheckoutPaymentBadges } from "../util.checkout-reassurance";

interface CheckoutOrderSummaryProps {
  items: CartItem[];
  reservationMode: ReservationMode;
  taxSettings?: TaxSettings;
  cancellationPolicy?: CancellationPolicy;
  googleRating?: CheckoutGoogleRating | null;
  globalStartDate: string | null;
  globalEndDate: string | null;
  subtotal: number;
  originalSubtotal: number;
  totalSavings: number;
  totalDeposit: number;
  totals: CheckoutTotals;
  hasDeliveryLegs: boolean;
  deliveryFee: number;
  deliveryFeeReady: boolean;
  tulipInsurance?: CheckoutTulipInsurance;
  tulipQuote: {
    preview: TulipQuotePreview;
    isLoading: boolean;
    isFetched: boolean;
    appliedAmount: number;
  };
  tulipInsuranceOptIn: boolean;
  lineResolutions: Record<string, LineResolutionState>;
  promo: CheckoutPromo | null;
  discountAmount: number;
  onEditDates: () => void;
  /** `card` = desktop sticky card; `bare` = inside the mobile disclosure. */
  variant?: "card" | "bare";
  className?: string;
}

const SummaryRow = ({
  label,
  value,
  tone = "default",
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: "default" | "success" | "muted";
}) => (
  <div className="flex items-center justify-between gap-l text-body-m">
    <span className="text-muted-foreground">{label}</span>
    <span
      className={cn(
        "tabular-nums",
        tone === "success" && "font-medium text-success",
        tone === "muted" && "text-muted-foreground",
      )}
    >
      {value}
    </span>
  </div>
);

export const CheckoutOrderSummary = ({
  items,
  reservationMode,
  taxSettings,
  cancellationPolicy,
  googleRating,
  globalStartDate,
  globalEndDate,
  subtotal,
  originalSubtotal,
  totalSavings,
  totalDeposit,
  totals,
  hasDeliveryLegs,
  deliveryFee,
  deliveryFeeReady,
  tulipInsurance,
  tulipQuote,
  tulipInsuranceOptIn,
  lineResolutions,
  promo,
  discountAmount,
  onEditDates,
  variant = "card",
  className,
}: CheckoutOrderSummaryProps) => {
  const t = useTranslations("storefront.checkout");
  const tDates = useTranslations("storefront.dateSelection");
  const formatMoney = useFormatMoney();
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const isDiscountVisible = useDiscountVisibility();

  const insuranceState = getCheckoutInsuranceState({
    mode: tulipInsurance?.enabled ? tulipInsurance.mode : "no_public",
    preview: tulipQuote.preview,
    isLoading: tulipQuote.isLoading,
    isFetched: tulipQuote.isFetched,
    checked: tulipInsuranceOptIn,
  });
  const showInsurance = insuranceState !== "hidden";
  const showInsuranceLine = showInsurance && insuranceState !== "loading";
  const isCoverApplied = insuranceState === "included" || insuranceState === "selected";
  const insuranceValue = (() => {
    if (insuranceState === "unavailable") return t("insuranceOptionalUnavailableShort");
    if (insuranceState === "included") return t("insuranceIncluded");
    if (tulipQuote.appliedAmount > 0) return formatMoney(tulipQuote.appliedAmount);
    return isCoverApplied ? t("insuranceOptionalEnabled") : t("insuranceOptionalDisabled");
  })();

  const orderedLines = groupCartLinesByParent(items).flatMap((group) => [
    { item: group.line, parentName: undefined },
    ...group.children.map((child) => ({ item: child, parentName: group.line.productName })),
  ]);

  // The real dates, and the days billed when the pickup day is not.
  const billedWindow = cartBilledWindow(items, globalStartDate, globalEndDate);
  const periodLabel = (() => {
    if (!globalStartDate || !globalEndDate) return null;
    const dateFormat = new Intl.DateTimeFormat(formatLocale, {
      day: "numeric",
      month: "short",
      timeZone: timezone,
    });
    const dates = `${dateFormat.format(new Date(globalStartDate))} → ${dateFormat.format(new Date(globalEndDate))}`;
    if (billedWindow) return dates;
    const { days, hours } = getDetailedDuration(globalStartDate, globalEndDate);
    const duration =
      days === 0
        ? `${hours}h`
        : hours === 0
          ? `${days}${t("dayAbbreviation")}`
          : `${days}${t("dayAbbreviation")} ${hours}h`;
    return `${dates} · ${duration}`;
  })();

  return (
    // The card variant is the raised Card shell (its padding read from
    // `--card-padding`); inline, the summary is a bare column.
    <div
      className={cn(
        "flex flex-col gap-xl",
        variant === "card" && [cardVariants({ variant: "raised" }), "p-(--card-padding)"],
        className,
      )}
      data-slot={variant === "card" ? "card" : undefined}
      data-variant={variant === "card" ? "raised" : undefined}
    >
      {variant === "card" && (
        <SectionHeader
          title={t("summary")}
          level="h2"
          size="subtitle"
          className="mb-zero sm:mb-zero"
        />
      )}

      {periodLabel && (
        <div
          className={cn(
            "flex items-center justify-between gap-m",
            "corner-m px-l py-m",
            "text-body-m",
            "bg-muted",
          )}
        >
          <span className="min-w-0">
            <span className="block truncate">{periodLabel}</span>
            {billedWindow ? (
              <span className="block text-body-s text-muted-foreground">
                {tDates("billedDaysPickupDayUnbilled", { days: billedWindow.days })}
              </span>
            ) : null}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onEditDates}
            aria-label={t("advanceNotice.editDates")}
            className="shrink-0"
          >
            <CalendarDays />
          </Button>
        </div>
      )}

      <ul className="flex flex-col gap-l">
        {orderedLines.map(({ item, parentName }) => {
          const priceResult = calculateCartItemPrice(item, globalStartDate, globalEndDate);
          const showItemDiscount = isDiscountVisible(getEffectiveDiscountPercent(priceResult));
          const billingDetail = getStorefrontBillingDetail(
            item,
            priceResult,
            globalStartDate,
            globalEndDate,
          );
          const resolution = lineResolutions[item.lineId];
          const attributes = item.resolvedAttributes ?? item.selectedAttributes;

          return (
            <li
              key={item.lineId}
              className={cn("flex flex-wrap gap-x-l gap-y-m", parentName && "ml-xl edge-l-s pl-l")}
            >
              <ProductImage
                src={item.productImage}
                alt={item.productName}
                sizes="56px"
                containerClassName="h-12 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-xs">
                  <p className="truncate text-body-m font-medium">{item.productName}</p>
                  {isCoverApplied &&
                    tulipQuote.preview.insuredProductIds.includes(item.productId) && (
                      <InsuredProductShield label={t("insuranceCoveredProductTooltip")} />
                    )}
                </div>
                {attributes && Object.keys(attributes).length > 0 && (
                  <p className="truncate text-body-s text-muted-foreground">
                    {Object.values(attributes).join(" · ")}
                  </p>
                )}
                <p className="text-body-s text-muted-foreground">
                  {parentName && priceResult.subtotal === 0
                    ? t("included")
                    : priceResult.subtotal === 0
                      ? t("free")
                      : `${item.quantity} × ${formatMoney(priceResult.subtotal / Math.max(1, item.quantity))}${
                          isFixedPriceProduct(item) ? ` · ${t("fixedPrice")}` : ""
                        }`}
                </p>
                {resolution?.status === "loading" && (
                  <p className="text-body-s text-muted-foreground">
                    {t("lineCheckingAvailability")}
                  </p>
                )}
                {(resolution?.status === "invalid" || item.unavailableReason) && (
                  <FieldError className="text-body-s">{t("lineNeedsUpdateInline")}</FieldError>
                )}
              </div>
              <div className="text-right">
                <Price
                  amount={priceResult.subtotal}
                  size="sm"
                  showFreeBadge
                  freeLabel={parentName ? t("included") : undefined}
                />
                {showItemDiscount && priceResult.discountPercent != null && (
                  <p className="text-body-s text-success">
                    -{Math.floor(priceResult.discountPercent)}%
                  </p>
                )}
              </div>
              {billingDetail || priceResult.seasonalSegments?.length ? (
                <div className="flex w-full flex-col gap-m">
                  <BillingDetail detail={billingDetail} />
                  <SeasonalPriceBreakdown
                    segments={priceResult.seasonalSegments}
                    seasons={item.seasonalPricings}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <Separator />

      <div className="flex flex-col gap-m">
        {totalSavings > 0 ? (
          <>
            <SummaryRow
              label={t("pricing.subtotal")}
              value={<s>{formatMoney(originalSubtotal)}</s>}
              tone="muted"
            />
            <SummaryRow
              label={t("pricing.discount")}
              value={`-${formatMoney(totalSavings)}`}
              tone="success"
            />
          </>
        ) : (
          <SummaryRow label={t("pricing.subtotal")} value={formatMoney(subtotal)} />
        )}

        {promo && discountAmount > 0 && (
          <SummaryRow
            label={
              promo.source === "code"
                ? t("promoCode.discount", { code: promo.code })
                : t("promoCode.partnerPerk")
            }
            value={`-${formatMoney(discountAmount)}`}
            tone="success"
          />
        )}

        {hasDeliveryLegs && (
          <SummaryRow
            label={t("deliveryFee")}
            value={
              !deliveryFeeReady ? "—" : deliveryFee === 0 ? t("free") : formatMoney(deliveryFee)
            }
            tone={deliveryFeeReady && deliveryFee === 0 ? "success" : "default"}
          />
        )}

        {insuranceState === "loading" && (
          <SummaryRow
            label={t("insuranceLineLabel")}
            value={t("insuranceEstimating")}
            tone="muted"
          />
        )}
        {showInsuranceLine && <SummaryRow label={t("insuranceLineLabel")} value={insuranceValue} />}

        <Separator />

        <div className="flex items-baseline justify-between gap-l">
          <span className="text-body-l font-medium">{t("pricing.total")}</span>
          <Price amount={totals.total} size="lg" tone="primary" />
        </div>

        {totals.isPartialPayment && (
          <>
            <SummaryRow
              label={t("toPayNow")}
              value={<Price amount={totals.amountDueNow} size="sm" />}
            />
            <p className="text-body-s text-muted-foreground">
              {t("remainingAtPickup", { amount: formatMoney(totals.remainingAmount) })}
            </p>
          </>
        )}

        {totalDeposit > 0 && (
          <div className="mt-xs flex flex-col gap-xs edge-t-s pt-m">
            <CheckoutDeposit amount={totalDeposit} reservationMode={reservationMode} />
          </div>
        )}

        <CheckoutLateFee className={cn(totalDeposit <= 0 && "mt-xs edge-t-s pt-m")} />

        {taxSettings?.enabled && (
          <p className="text-body-s text-muted-foreground">
            {taxSettings.displayMode === "inclusive"
              ? t("pricesIncludeTax")
              : t("pricesExcludeTax")}
          </p>
        )}

        <CancellationPolicyNotice
          policy={cancellationPolicy}
          variant="row"
          className="mt-xs edge-t-s pt-m"
        />

        {shouldShowCheckoutPaymentBadges(reservationMode, totals.total) ? (
          <PaymentMethodBadges showSecureLabel className="mt-xs edge-t-s pt-m" />
        ) : null}

        {googleRating ? (
          <p className="mt-xs flex items-center justify-center gap-s edge-t-s pt-m text-body-s text-muted-foreground">
            <Star aria-hidden="true" className="size-3.5 shrink-0 fill-warning text-warning" />
            <span>
              {googleRating.reviewCount !== null
                ? t("googleRatingWithCount", {
                    rating: new Intl.NumberFormat(formatLocale, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }).format(googleRating.rating),
                    count: googleRating.reviewCount,
                  })
                : t("googleRating", {
                    rating: new Intl.NumberFormat(formatLocale, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }).format(googleRating.rating),
                  })}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
};
