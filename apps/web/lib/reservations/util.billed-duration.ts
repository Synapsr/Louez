import type { PricingMode } from "@louez/types";
import {
  billedPeriodCount,
  calculateDurationMinutes,
  isRateBasedProduct,
  priceDurationToMinutes,
} from "@louez/utils";

import type { StorefrontProductPricing } from "@/lib/storefront/storefront.types";
import {
  getStorefrontBillingDetail,
  getStorefrontProductPrice,
  toCartItemForPricing,
  type StorefrontBillingDetail,
} from "@/lib/utils/util.storefront-product-pricing";

/** How a line's price was reached, in the storefront's words. */
export interface LineBillingNote {
  /** The rate the engine picked ("Forfait appliqué : 1 semaine"); null for a per-period price. */
  detail: StorefrontBillingDetail | null;
  /** The length billed, in minutes, only when it differs from the rental's own length. */
  billedMinutes: number | null;
}

const PRICING_MODES: readonly PricingMode[] = ["hour", "day", "week"];

const differingBilledMinutes = (
  billedMinutes: number | null,
  startDate: Date,
  endDate: Date,
): number | null =>
  billedMinutes !== null && billedMinutes !== calculateDurationMinutes(startDate, endDate)
    ? billedMinutes
    : null;

/**
 * The billing note of a product line being priced: the same detail the
 * storefront cart shows for a rate-based product, and the billed length when
 * it is not the rental's (2 days 20 hours billed 1 week, or 3 days, or the
 * days after an unbilled pickup day). Null when there is nothing to explain:
 * no period, a fixed price, a price that follows the period exactly.
 */
export const getLineBillingNote = ({
  product,
  startDate,
  endDate,
  timezone,
  pickupDayUnbilled = false,
}: {
  product: StorefrontProductPricing;
  startDate: Date | undefined;
  endDate: Date | undefined;
  timezone?: string;
  /** The reservation does not bill its pickup day. */
  pickupDayUnbilled?: boolean;
}): LineBillingNote | null => {
  if (!startDate || !endDate || endDate <= startDate || product.pricingKind === "fixed") {
    return null;
  }

  if (isRateBasedProduct({ basePeriodMinutes: product.basePeriodMinutes })) {
    const input = { product, startDate, endDate, timezone, pickupDayUnbilled };
    const detail = getStorefrontBillingDetail(
      toCartItemForPricing(input),
      getStorefrontProductPrice(input),
    );
    const billedMinutes =
      detail?.mode === "rate"
        ? detail.periodMinutes
        : detail?.mode === "package"
          ? detail.periodMinutes * detail.count
          : null;
    const differing = differingBilledMinutes(billedMinutes, startDate, endDate);

    return detail || differing !== null ? { detail, billedMinutes: differing } : null;
  }

  const mode = product.pricingMode ?? "day";
  const periods = billedPeriodCount({
    start: startDate,
    end: endDate,
    timezone,
    pickupDayUnbilled,
    pricingKind: product.pricingKind,
    pricingMode: mode,
    basePeriodMinutes: product.basePeriodMinutes,
  });
  const billedMinutes = differingBilledMinutes(
    priceDurationToMinutes(periods, mode),
    startDate,
    endDate,
  );

  return billedMinutes !== null ? { detail: null, billedMinutes } : null;
};

/**
 * The billed length of a line already recorded, read from its pricing
 * breakdown: periods times the pricing mode, when it differs from the
 * rental's length. Null when the breakdown cannot tell: none recorded, a
 * price typed by hand, a fixed price, or a rate-based product (its periods
 * are not the rate that was billed).
 */
export const getRecordedBilledMinutes = ({
  breakdown,
  basePeriodMinutes,
  startDate,
  endDate,
}: {
  breakdown: Record<string, unknown> | null | undefined;
  basePeriodMinutes: number | null | undefined;
  startDate: Date;
  endDate: Date;
}): number | null => {
  if (
    !breakdown ||
    breakdown.isManualOverride === true ||
    breakdown.pricingKind === "fixed" ||
    isRateBasedProduct({ basePeriodMinutes })
  ) {
    return null;
  }

  const { duration, pricingMode } = breakdown;
  const mode = PRICING_MODES.find((candidate) => candidate === pricingMode);
  if (typeof duration !== "number" || duration <= 0 || !mode) return null;

  return differingBilledMinutes(priceDurationToMinutes(duration, mode), startDate, endDate);
};
