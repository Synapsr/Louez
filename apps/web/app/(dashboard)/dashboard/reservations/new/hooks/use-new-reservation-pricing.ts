import { useCallback, useMemo } from "react";
import { useStoreDurationRounding, useStoreTimezone } from "@/contexts/store-context";

import type { PricingMode } from "@louez/types";
import { billedPeriodCount, calculateDuration } from "@louez/utils";

import { getDetailedDuration } from "@/lib/utils/duration";

import type { CustomItem, Product, ProductPricingDetails, SelectedProduct } from "../types";
import { customItemPeriods } from "../utils/custom-item-form";
import { productLinePricing } from "../utils/product-line-pricing";

interface UseNewReservationPricingParams {
  startDate: Date | undefined;
  endDate: Date | undefined;
  /** The server's instant a promotion is in force at (`NewReservationFormProps.pricedAt`). */
  pricedAt: Date;
  selectedProducts: SelectedProduct[];
  customItems: CustomItem[];
  products: Product[];
  /** The reservation does not bill its pickup day. */
  pickupDayUnbilled: boolean;
}

export function useNewReservationPricing({
  startDate,
  endDate,
  pricedAt,
  selectedProducts,
  customItems,
  products,
  pickupDayUnbilled,
}: UseNewReservationPricingParams) {
  const timezone = useStoreTimezone();
  const durationRounding = useStoreDurationRounding();
  // The periods a price typed per period counts, as the server counts them:
  // the billed days when the pickup day is not billed.
  const calculateDurationForMode = useCallback(
    (start: Date, end: Date, mode: PricingMode) =>
      billedPeriodCount({
        start,
        end,
        timezone,
        pickupDayUnbilled,
        pricingKind: "duration",
        pricingMode: mode,
      }),
    [pickupDayUnbilled, timezone],
  );

  // The rental's own length, in days.
  const duration = useMemo(() => {
    if (!startDate || !endDate) {
      return 0;
    }

    return calculateDuration(startDate, endDate, "day");
  }, [endDate, startDate]);

  const detailedDuration = useMemo(() => {
    if (!startDate || !endDate) {
      return null;
    }

    return getDetailedDuration(startDate, endDate);
  }, [endDate, startDate]);

  const hasItems = selectedProducts.length > 0 || customItems.length > 0;

  const getProductPricingDetails = useCallback(
    (product: Product, selectedItem?: SelectedProduct): ProductPricingDetails =>
      productLinePricing({
        product,
        selectedItem,
        startDate,
        endDate,
        timezone,
        durationRounding,
        now: pricedAt,
        pickupDayUnbilled,
      }),
    [durationRounding, endDate, pickupDayUnbilled, pricedAt, startDate, timezone],
  );

  const getCustomItemTotal = useCallback(
    (item: CustomItem) => {
      if (!startDate || !endDate) {
        return 0;
      }

      return (
        item.unitPrice *
        item.quantity *
        customItemPeriods(
          item.pricingKind,
          calculateDurationForMode(startDate, endDate, item.pricingMode),
        )
      );
    },
    [calculateDurationForMode, endDate, startDate],
  );

  const { subtotal, originalSubtotal, deposit, totalSavings } = useMemo(() => {
    if (!startDate || !endDate || !hasItems || duration === 0) {
      return { subtotal: 0, originalSubtotal: 0, deposit: 0, totalSavings: 0 };
    }

    let subtotalAmount = 0;
    let originalAmount = 0;
    let depositAmount = 0;

    for (const item of selectedProducts) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) continue;

      const productDeposit = parseFloat(product.deposit || "0");
      const pricing = getProductPricingDetails(product, item);
      // The price a line would have had: the catalogue's before its rates,
      // or the rate's before a discount set on this line, whichever is
      // higher. A rate billing more than the base (a week for three days) is
      // no saving, so it never takes from the savings of the other lines.
      const calculatedSubtotal = item.priceOverride
        ? getProductPricingDetails(product, { ...item, priceOverride: undefined }).lineSubtotal
        : pricing.lineSubtotal;

      originalAmount += Math.max(
        pricing.lineOriginalSubtotal,
        calculatedSubtotal,
        pricing.lineSubtotal,
      );
      subtotalAmount += pricing.lineSubtotal;
      depositAmount += productDeposit * item.quantity;
    }

    for (const item of customItems) {
      const itemDuration = calculateDurationForMode(startDate, endDate, item.pricingMode);
      const itemTotal = item.unitPrice * itemDuration * item.quantity;
      subtotalAmount += itemTotal;
      originalAmount += itemTotal;
      depositAmount += item.deposit * item.quantity;
    }

    return {
      subtotal: subtotalAmount,
      originalSubtotal: originalAmount,
      deposit: depositAmount,
      totalSavings: originalAmount - subtotalAmount,
    };
  }, [
    calculateDurationForMode,
    customItems,
    duration,
    endDate,
    getProductPricingDetails,
    hasItems,
    products,
    selectedProducts,
    startDate,
  ]);

  return {
    calculateDurationForMode,
    duration,
    detailedDuration,
    hasItems,
    subtotal,
    originalSubtotal,
    deposit,
    totalSavings,
    getProductPricingDetails,
    getCustomItemTotal,
  };
}
