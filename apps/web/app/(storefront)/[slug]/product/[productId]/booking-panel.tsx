"use client";

import { type ReactNode, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import type { CancellationPolicy } from "@louez/types";
import { toastManager } from "@louez/ui";

import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import { useQuickAdd } from "@/components/storefront/product/quick-add-provider";
import { useProductAvailability } from "@/components/storefront/product/use-product-availability";
import {
  clampBookingQuantity,
  resolveBookingCapacity,
} from "@/components/storefront/product/util.booking-capacity";
import {
  resolveActiveExtraIds,
  selectComplementaryAccessories,
  shouldOfferExtrasModal,
} from "@/components/storefront/product/util.complementary-accessories";

import type { ProductPageBooking, ProductPageProduct } from "@/lib/storefront/product-page.loader";
import type { AccessoryLink, StorefrontCatalogProduct } from "@/lib/storefront/storefront.types";
import { buildQuoteRequestHref } from "@/lib/storefront/util.quote-request";
import {
  findBlockingRequiredAccessories,
  getRequiredAccessoryUnitQuantity,
  selectRequiredAccessories,
} from "@/lib/utils/cart-required-accessories";
import { formatDurationFromMinutes, validateMinRentalDurationMinutes } from "@louez/utils";
import { type RentalPeriodRules, parseRentalPeriod } from "@/lib/utils/util.rental-period";
import { deriveAttributeValues } from "@/lib/utils/util.variant-combinations";

import { type CartPeriod, useCartActions, useCartState } from "@/contexts/cart-context";

import { BookingPanelView } from "./booking-panel-view";
import { useProductExtras } from "./product-extras-context";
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
 * extras, price, one button. The period starts from the link's
 * (`?startDate=…&endDate=…`, as the catalog writes it), else the cart's, so a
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
  const { period: cartPeriod, items: cartItems, isHydrated, isEmpty } = useCartState();
  const { setPeriod: setCartPeriod } = useCartActions();
  const searchParams = useSearchParams();
  const urlStart = searchParams.get("startDate");
  const urlEnd = searchParams.get("endDate");
  const { selectedExtraIds, clearExtras } = useProductExtras();
  const quickAdd = useQuickAdd();
  const periodFieldRef = useRef<HTMLDivElement>(null);

  const [periodOverride, setPeriodOverride] = useState<RentalPeriodValue | null>(null);
  const [isPeriodOpen, setIsPeriodOpen] = useState(false);
  const [requestedQuantity, setRequestedQuantity] = useState(1);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const requiredAccessories = useMemo(() => selectRequiredAccessories(accessories), [accessories]);

  // The cart's period as restored on arrival (`undefined` until restored).
  const [arrivalCartPeriod, setArrivalCartPeriod] = useState<CartPeriod | null | undefined>();
  const [seenCartPeriod, setSeenCartPeriod] = useState<CartPeriod | null>(null);
  if (isHydrated && arrivalCartPeriod === undefined) {
    setArrivalCartPeriod(cartPeriod);
    setSeenCartPeriod(cartPeriod);
  } else if (isHydrated && cartPeriod !== seenCartPeriod) {
    setSeenCartPeriod(cartPeriod);
    // Dates chosen since for an empty cart (header) replace the ones kept here.
    if (isEmpty && cartPeriod) setPeriodOverride(null);
  }
  // By identity: choosing the arrival's own dates again is a choice too.
  const cartPeriodChanged = arrivalCartPeriod !== undefined && cartPeriod !== arrivalCartPeriod;

  // The dates kept here, else the link's until the visitor chooses the cart's
  // dates (here or in the header), else the cart's.
  const period = useMemo(
    () =>
      periodOverride ??
      (cartPeriodChanged ? null : parseRentalPeriod(urlStart, urlEnd)) ??
      toPeriodValue(cartPeriod),
    [cartPeriod, cartPeriodChanged, periodOverride, urlEnd, urlStart],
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
  const offerableOptionalExtras = useMemo(
    () => selectComplementaryAccessories(accessories, cartProductIds),
    [accessories, cartProductIds],
  );
  // Drop optional extras already sitting in the cart or out of stock so the
  // price preview and add-to-cart action never double-count them.
  const activeExtraIds = useMemo(
    () => resolveActiveExtraIds(selectedExtraIds, offerableOptionalExtras),
    [offerableOptionalExtras, selectedExtraIds],
  );
  const selectedOptionalExtras = useMemo(
    () => offerableOptionalExtras.filter((accessory) => activeExtraIds.has(accessory.id)),
    [activeExtraIds, offerableOptionalExtras],
  );

  // Required accessories and selected optional extras ride along at their own
  // price, so the panel's total reflects everything the cart will hold.
  const pricedExtras = useMemo(
    () => [
      ...requiredAccessories.map((accessory) => ({
        accessory,
        quantity: getRequiredAccessoryUnitQuantity(accessory) * quantity,
      })),
      ...selectedOptionalExtras.map((accessory) => ({
        accessory,
        quantity: 1,
      })),
    ],
    [quantity, requiredAccessories, selectedOptionalExtras],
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

  // An empty cart takes the dates, so the header and the next products show
  // them. Lines already in the cart keep theirs: the dates stay on this page.
  const handlePeriodChange = (next: RentalPeriodValue) => {
    if (!isEmpty) {
      setPeriodOverride(next);
      return;
    }
    setPeriodOverride(null);
    setCartPeriod(next.start.toISOString(), next.end.toISOString());
  };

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

    const offerModal = shouldOfferExtrasModal(activeExtraIds, offerableOptionalExtras);

    addToCart({
      period,
      quantity,
      maxQuantity: capacity.maxQuantity,
      selectedAttributes,
      extraIds: activeExtraIds,
      openDrawer: !offerModal,
    });
    clearExtras();

    if (offerModal) {
      const catalogProduct: StorefrontCatalogProduct = {
        ...product,
        quantity: capacity.maxQuantity,
        bookingAttributeAxes: booking.attributeAxes,
        accessories,
      };
      quickAdd.offerExtras(
        catalogProduct,
        {
          startDate: period.start.toISOString(),
          endDate: period.end.toISOString(),
        },
        quantity,
      );
    }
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
      periodProductId={product.id}
      periodFieldRef={periodFieldRef}
      isPeriodOpen={isPeriodOpen}
      setIsPeriodOpen={setIsPeriodOpen}
      setPeriodOverride={handlePeriodChange}
      quantity={quantity}
      maxQuantity={capacity.maxQuantity}
      isSelectionUnavailable={capacity.isSelectionUnavailable}
      setRequestedQuantity={setRequestedQuantity}
      attributeValues={attributeValues}
      selectedAttributes={selectedAttributes}
      setSelectedAttributes={setSelectedAttributes}
      selectionHint={selectionHint}
      accessories={requiredAccessories}
      selectedOptionalExtras={selectedOptionalExtras}
      price={price}
      isFirstCheck={isFirstCheck}
      ctaLabel={ctaLabel}
      isCtaDisabled={isCtaDisabled}
      blockedReason={blockedReason}
      handleReserve={handleReserve}
    />
  );
};
