import type {
  AppliedProductPromotion,
  DurationRoundingMode,
  PricingKind,
  PricingMode,
  ProductPromotion,
  Rate,
} from "@louez/types";
import { applyProductPromotion } from "@louez/utils";
import {
  calculateDuration,
  calculateFixedPrice,
  calculateRentalPrice,
  calculateRateBasedPrice,
  calculateDurationMinutes,
  calculateSeasonalAwarePrice,
  resolveBilledWindow,
  type BilledWindow,
  type ProductPricing,
  type PricingSegment,
  type SeasonalPricingConfig,
} from "@louez/utils";

/** Pricing tier once the storefront has parsed its decimals. */
export interface CartPricingTier {
  id: string;
  minDuration: number;
  discountPercent: number;
  period?: number | null;
  price?: number | null;
}

/**
 * Minimal cart item shape required for price calculation.
 * Compatible with CartItem from cart-context.
 */
export interface CartItemForPricing {
  timezone?: string;
  /** The zone that decides the promotion, when it is not `timezone` (`PricingCatalogProduct.promotionTimezone`). */
  promotionTimezone?: string;
  durationRounding?: DurationRoundingMode;
  promotion?: ProductPromotion | null;
  price: number;
  deposit: number;
  quantity: number;
  startDate: string;
  endDate: string;
  pricingMode: PricingMode;
  pricingKind?: PricingKind;
  productPricingMode?: PricingMode | null;
  basePeriodMinutes?: number | null;
  enforceStrictTiers?: boolean;
  pricingTiers?: CartPricingTier[];
  seasonalPricings?: SeasonalPricingConfig[];
  /** The pickup day is not billed (the store's rule over the cart's period, or the reservation's). */
  pickupDayUnbilled?: boolean;
}

export interface CartItemPriceResult {
  promotion?: AppliedProductPromotion | null;
  seasonalSegments?: PricingSegment[];
  subtotal: number;
  originalSubtotal: number;
  savings: number;
  /** Configured duration discount or product promotion; excludes rate-grid comparisons. */
  discountPercent: number | null;
  /** The calendar days billed when the pickup day is not; null when the real period is. */
  billedWindow: BilledWindow | null;
}

/**
 * The calendar days a cart line is billed for when its pickup day is not
 * (`resolveBilledWindow`); null when it bills its real period.
 */
export function cartItemBilledWindow(
  item: CartItemForPricing,
  globalStartDate: string | null,
  globalEndDate: string | null,
): BilledWindow | null {
  const start = globalStartDate || item.startDate;
  const end = globalEndDate || item.endDate;
  if (!start || !end) return null;
  return resolveBilledWindow({
    start,
    end,
    timezone: item.timezone,
    pickupDayUnbilled: item.pickupDayUnbilled,
    product: {
      pricingKind: item.pricingKind,
      pricingMode: item.productPricingMode || item.pricingMode || "day",
      basePeriodMinutes: item.basePeriodMinutes,
    },
  });
}

/**
 * The days a cart bills when its pickup day is not: the window of its lines
 * priced per day or longer, null when none of them skips the pickup day.
 */
export function cartBilledWindow(
  items: readonly CartItemForPricing[],
  globalStartDate: string | null,
  globalEndDate: string | null,
): BilledWindow | null {
  for (const item of items) {
    const window = cartItemBilledWindow(item, globalStartDate, globalEndDate);
    if (window) return window;
  }
  return null;
}

/**
 * Calculate the correct subtotal for a single cart item.
 *
 * Handles all pricing modes:
 * - Seasonal-aware pricing (segments by date range)
 * - Rate-based products (basePeriodMinutes, linear interpolation)
 * - Tier-based progressive pricing (minDuration + discountPercent)
 * - Simple fixed-price (basePrice * duration * quantity)
 * - Unbilled evening pickup: an eligible line is priced over its billed
 *   window (`resolveBilledWindow`), as the server prices it
 *
 * This is the single source of truth for per-item pricing.
 * Used by cart-context, cart-sidebar, checkout-order-summary, reservation-payload
 * and the storefront display price (util.storefront-product-pricing).
 */
function calculateRegularCartItemPrice(
  item: CartItemForPricing,
  globalStartDate: string | null,
  globalEndDate: string | null,
): CartItemPriceResult {
  const start = globalStartDate || item.startDate;
  const end = globalEndDate || item.endDate;
  const itemPricingMode = item.productPricingMode || item.pricingMode || "day";

  if (item.pricingKind === "fixed") {
    const result = calculateFixedPrice(
      {
        basePrice: item.price,
        deposit: item.deposit,
        pricingMode: itemPricingMode,
      },
      item.quantity,
    );

    return {
      subtotal: result.subtotal,
      originalSubtotal: result.originalSubtotal,
      savings: 0,
      discountPercent: 0,
      billedWindow: null,
    };
  }

  // Build rates array from pricing tiers (for rate-based products)
  const rates: Rate[] = (item.pricingTiers || [])
    .filter(
      (tier): tier is typeof tier & { price: number; period: number } =>
        typeof tier.price === "number" &&
        tier.price >= 0 &&
        typeof tier.period === "number" &&
        tier.period > 0,
    )
    .map((tier, index) => ({
      id: tier.id,
      price: tier.price,
      period: tier.period,
      displayOrder: index,
    }));

  const billedWindow = cartItemBilledWindow(item, globalStartDate, globalEndDate);

  // 1. Seasonal-aware calculation (handles both rate-based and tier-based
  // internally), and the calendar days of a line whose pickup day is not billed.
  if (((item.seasonalPricings?.length ?? 0) > 0 || billedWindow) && start && end) {
    const result = calculateSeasonalAwarePrice(
      {
        timezone: item.timezone,
        basePrice: item.price,
        basePeriodMinutes: item.basePeriodMinutes ?? null,
        deposit: item.deposit,
        pricingKind: item.pricingKind,
        pricingMode: itemPricingMode,
        enforceStrictTiers: item.enforceStrictTiers ?? false,
        durationRounding: item.durationRounding,
        tiers: (item.pricingTiers || []).map((t, i) => ({
          id: t.id,
          minDuration: t.minDuration,
          discountPercent: t.discountPercent,
          displayOrder: i,
        })),
        rates,
      },
      item.seasonalPricings ?? [],
      start,
      end,
      item.quantity,
      billedWindow,
    );

    return {
      billedWindow,
      seasonalSegments: result.isSeasonal ? result.segments : undefined,
      subtotal: result.subtotal,
      originalSubtotal: result.originalSubtotal,
      savings: result.savings,
      discountPercent:
        !(item.basePeriodMinutes && item.basePeriodMinutes > 0) &&
        result.savings > 0 &&
        result.originalSubtotal > 0
          ? Math.round((result.savings / result.originalSubtotal) * 100)
          : null,
    };
  }

  // 2. Rate-based products (basePeriodMinutes > 0)
  const basePeriodMinutes = item.basePeriodMinutes;
  if (typeof basePeriodMinutes === "number" && basePeriodMinutes > 0 && start && end) {
    const durationMinutes = calculateDurationMinutes(start, end);

    const result = calculateRateBasedPrice(
      {
        basePrice: item.price,
        basePeriodMinutes,
        deposit: item.deposit,
        rates,
        enforceStrictTiers: item.enforceStrictTiers ?? false,
        durationRounding: item.durationRounding,
      },
      durationMinutes,
      item.quantity,
    );

    return {
      subtotal: result.subtotal,
      originalSubtotal: result.originalSubtotal,
      savings: result.savings,
      discountPercent: null,
      billedWindow: null,
    };
  }

  // 3. Tier-based progressive pricing
  if (item.pricingTiers && item.pricingTiers.length > 0 && start && end) {
    const duration = calculateDuration(start, end, itemPricingMode);
    const pricing: ProductPricing = {
      basePrice: item.price,
      deposit: item.deposit,
      pricingKind: item.pricingKind,
      pricingMode: itemPricingMode,
      tiers: item.pricingTiers.map((t, i) => ({
        ...t,
        displayOrder: i,
      })),
    };
    const result = calculateRentalPrice(pricing, duration, item.quantity);

    return {
      subtotal: result.subtotal,
      originalSubtotal: result.originalSubtotal,
      savings: result.savings,
      discountPercent: result.discountPercent,
      billedWindow: null,
    };
  }

  // 4. Simple duration-based fallback
  const duration = start && end ? calculateDuration(start, end, itemPricingMode) : 1;
  const subtotal = item.price * item.quantity * duration;

  return {
    subtotal,
    originalSubtotal: subtotal,
    savings: 0,
    discountPercent: null,
    billedWindow: null,
  };
}

export function calculateCartItemPrice(
  item: CartItemForPricing,
  globalStartDate: string | null,
  globalEndDate: string | null,
  now?: Date,
): CartItemPriceResult {
  const regular = calculateRegularCartItemPrice(item, globalStartDate, globalEndDate);
  const discounted = applyProductPromotion(
    regular.subtotal,
    item.promotion,
    item.promotionTimezone ?? item.timezone,
    now,
  );
  if (!discounted.promotion) return regular;
  return {
    ...regular,
    subtotal: discounted.subtotal,
    originalSubtotal: discounted.promotion.originalSubtotal,
    savings: discounted.promotion.discountAmount,
    discountPercent: discounted.promotion.percentage,
    promotion: discounted.promotion,
  };
}
