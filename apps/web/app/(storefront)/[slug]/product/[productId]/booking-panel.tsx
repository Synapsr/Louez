"use client";

import { type ReactNode, useMemo, useRef, useState } from "react";

import { useTranslations } from "next-intl";

import type { CancellationPolicy } from "@louez/types";
import { toastManager } from "@louez/ui";

import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import { useProductAvailability } from "@/components/storefront/product/use-product-availability";
import {
  clampBookingQuantity,
  resolveBookingCapacity,
} from "@/components/storefront/product/util.booking-capacity";

import type { ProductPageBooking, ProductPageProduct } from "@/lib/storefront/product-page.loader";
import type { AccessoryLink } from "@/lib/storefront/storefront.types";
import { buildQuoteRequestHref } from "@/lib/storefront/util.quote-request";
import {
  findBlockingRequiredAccessories,
  getRequiredAccessoryUnitQuantity,
  selectOptionalAccessories,
  selectRequiredAccessories,
} from "@/lib/utils/cart-required-accessories";
import { formatDurationFromMinutes, validateMinRentalDurationMinutes } from "@louez/utils";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";
import { deriveAttributeValues } from "@/lib/utils/util.variant-combinations";

import { type CartPeriod, useCartState } from "@/contexts/cart-context";

import { BookingPanelView } from "./booking-panel-view";
import type { ProductRatingSummary } from "./product-summary";
import { useAddToCart } from "./use-add-to-cart";
import { useBookingPrice } from "./use-booking-price";

interface BookingPanelProps {
  product: ProductPageProduct;
  booking: ProductPageBooking;
  accessories: AccessoryLink[];
  /** Title, price and availability, rendered above the panel in its column. */
  information: ReactNode;
  ratingSummary?: ProductRatingSummary | null;
  cancellationPolicy?: CancellationPolicy | null;
  canRequestQuote?: boolean;
  showPaymentMethods?: boolean;
}

const toPeriodValue = (period: CartPeriod | null): RentalPeriodValue | null =>
  period ? { start: new Date(period.startDate), end: new Date(period.endDate) } : null;

/**
 * The booking column of the product page: period, variant, quantity,
 * extras, price, one button. The period starts from the cart's so a
 * visitor who already chose dates never re-enters them. Renders the phone
 * sticky bar as a sibling so it can pin to the bottom of the whole page.
 */
export const BookingPanel = ({
  product,
  booking,
  accessories,
  information,
  ratingSummary,
  cancellationPolicy,
  canRequestQuote = false,
  showPaymentMethods = false,
}: BookingPanelProps) => {
  const t = useTranslations();
  const { period: cartPeriod, items: cartItems } = useCartState();
  const periodFieldRef = useRef<HTMLDivElement>(null);

  const [periodOverride, setPeriodOverride] = useState<RentalPeriodValue | null>(null);
  const [isPeriodOpen, setIsPeriodOpen] = useState(false);
  const [requestedQuantity, setRequestedQuantity] = useState(1);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const [selectedExtraIds, setSelectedExtraIds] = useState<ReadonlySet<string>>(() => new Set());
  const requiredAccessories = useMemo(() => selectRequiredAccessories(accessories), [accessories]);
  const optionalAccessories = useMemo(() => selectOptionalAccessories(accessories), [accessories]);

  // The cart's period is the default until the visitor edits the dates here.
  const period = useMemo(
    () => periodOverride ?? toPeriodValue(cartPeriod),
    [cartPeriod, periodOverride],
  );
  const periodRules: RentalPeriodRules = {
    pricingMode: product.pricingMode,
    businessHours: booking.businessHours,
    timezone: booking.timezone,
    advanceNoticeMinutes: booking.advanceNoticeMinutes,
    minRentalMinutes: booking.minRentalMinutes,
    maxRentalMinutes: booking.maxRentalMinutes,
  };

  const availability = useProductAvailability(product.id, period);
  const hasAxes = booking.attributeAxes.length > 0;
  const combinations = availability.combinations ?? booking.combinations;
  const attributeValues = useMemo(
    () =>
      availability.combinations
        ? deriveAttributeValues(booking.attributeAxes, {
            combinations: availability.combinations,
          })
        : booking.attributeValues,
    [availability.combinations, booking.attributeAxes, booking.attributeValues],
  );
  const capacity = resolveBookingCapacity({
    baseMaxQuantity: booking.maxQuantity,
    periodMaxQuantity: availability.maxQuantity,
    axes: booking.attributeAxes,
    combinations,
    selectedAttributes,
  });
  const quantity = clampBookingQuantity(requestedQuantity, capacity.maxQuantity);

  const cartProductIds = useMemo(
    () => new Set(cartItems.map((item) => item.productId)),
    [cartItems],
  );
  // Drop optional extras already sitting in the cart so the price preview and
  // add-to-cart action never double-count them.
  const activeExtraIds = useMemo<ReadonlySet<string>>(() => {
    const next = new Set<string>();
    for (const id of selectedExtraIds) {
      if (!cartProductIds.has(id)) next.add(id);
    }
    return next;
  }, [cartProductIds, selectedExtraIds]);

  const toggleExtra = (id: string) => {
    setSelectedExtraIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  // Required accessories and ticked optional extras ride along at their own
  // price, so the panel's total reflects everything the cart will hold.
  const pricedExtras = useMemo(
    () => [
      ...requiredAccessories.map((accessory) => ({
        accessory,
        quantity: getRequiredAccessoryUnitQuantity(accessory) * quantity,
      })),
      ...optionalAccessories
        .filter((accessory) => activeExtraIds.has(accessory.id))
        .map((accessory) => ({
          accessory,
          quantity: 1,
        })),
    ],
    [activeExtraIds, optionalAccessories, quantity, requiredAccessories],
  );
  const price = useBookingPrice({ product, period, quantity, extras: pricedExtras });
  const addToCart = useAddToCart({
    product,
    accessories,
    openDrawer: true,
  });

  const isFirstCheck =
    period !== null && availability.isChecking && availability.maxQuantity === undefined;
  const blockingAccessories = findBlockingRequiredAccessories(accessories, quantity);
  const blockedReason = capacity.isSelectionUnavailable
    ? t("storefront.product.selectionUnavailable")
    : blockingAccessories.length > 0
      ? t("storefront.product.requiredAccessoryOutOfStock")
      : null;
  const ctaLabel = isFirstCheck
    ? t("storefront.product.booking.checking")
    : t("storefront.product.addToCart");
  const isCtaDisabled = blockedReason !== null || isFirstCheck;

  const openPeriodPicker = () => {
    setIsPeriodOpen(true);
    periodFieldRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const handleReserve = () => {
    if (!period) {
      openPeriodPicker();
      return;
    }

    const durationCheck = validateMinRentalDurationMinutes(
      period.start,
      period.end,
      booking.minRentalMinutes,
    );
    if (!durationCheck.valid) {
      toastManager.add({
        title: t("storefront.product.minDurationError", {
          duration: formatDurationFromMinutes(booking.minRentalMinutes),
        }),
        type: "error",
      });
      openPeriodPicker();
      return;
    }

    addToCart({
      period,
      quantity,
      maxQuantity: capacity.maxQuantity,
      selectedAttributes,
      extraIds: activeExtraIds,
    });
    setSelectedExtraIds(new Set());
  };

  const selectionHint = hasAxes
    ? `${t("storefront.product.availableForSelection", { count: capacity.maxQuantity ?? 0 })} · ${
        capacity.allocationMode === "single"
          ? t("storefront.product.quantityPerCombinationHint")
          : t("storefront.product.openOptionsHint")
      }`
    : undefined;

  const quoteHref = canRequestQuote
    ? buildQuoteRequestHref({
        productSlug: product.slug ?? product.id,
        productName: product.name,
        startDate: period?.start ?? null,
        endDate: period?.end ?? null,
        quantity,
      })
    : null;

  return (
    <BookingPanelView
      product={product}
      booking={booking}
      information={information}
      ratingSummary={ratingSummary}
      cancellationPolicy={cancellationPolicy}
      quoteHref={quoteHref}
      showPaymentMethods={showPaymentMethods}
      period={period}
      periodRules={periodRules}
      periodFieldRef={periodFieldRef}
      isPeriodOpen={isPeriodOpen}
      setIsPeriodOpen={setIsPeriodOpen}
      setPeriodOverride={setPeriodOverride}
      quantity={quantity}
      maxQuantity={capacity.maxQuantity}
      isSelectionUnavailable={capacity.isSelectionUnavailable}
      setRequestedQuantity={setRequestedQuantity}
      attributeValues={attributeValues}
      selectedAttributes={selectedAttributes}
      setSelectedAttributes={setSelectedAttributes}
      selectionHint={selectionHint}
      accessories={accessories}
      extraIds={activeExtraIds}
      onToggleExtra={toggleExtra}
      cartProductIds={cartProductIds}
      price={price}
      isFirstCheck={isFirstCheck}
      ctaLabel={ctaLabel}
      isCtaDisabled={isCtaDisabled}
      blockedReason={blockedReason}
      handleReserve={handleReserve}
    />
  );
};
