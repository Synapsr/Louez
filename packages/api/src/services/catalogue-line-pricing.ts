import type {
  productPricingTiers,
  productSeasonalPricing,
  productSeasonalPricingTiers,
  products,
} from "@louez/db/schema";
import type {
  AppliedProductPromotion,
  BookingAttributeAxis,
  DurationRoundingMode,
  PricingKind,
  PricingMode,
  ProductPromotion,
  ProductTaxSettings,
  Rate,
  StockKind,
  StoreSettings,
} from "@louez/types";
import {
  applyProductPromotion,
  billedWindowDuration,
  calculateDuration,
  calculateFixedPrice,
  calculateSeasonalAwarePrice,
  resolveBilledWindow,
  shouldApplyPickupDayUnbilled,
  toStoreInstant,
  type BilledWindow,
  type SeasonalPricingConfig,
} from "@louez/utils";

/**
 * A line priced from the catalogue (docs/domain/reservation-changes.md):
 * pure, with no database import, so the server and the dashboard's forms
 * price a line with the same functions. `loadPricingCatalog`
 * (`pricing-catalog.ts`) reads the rows these functions take.
 */

/**
 * One product as the pricing engine sees it: base price, tiers, rates and
 * seasonal configs already normalized from the database rows, plus the stock
 * and tax fields checkout needs next to the price.
 */
export interface PricingCatalogProduct {
  /** The zone the billed days are counted in. */
  timezone?: string;
  /**
   * The zone that decides whether the promotion is in force, when it is not
   * `timezone`: a reservation keeps counting its days in the zone it was priced
   * in, a promotion follows the store's own.
   */
  promotionTimezone?: string;
  durationRounding?: DurationRoundingMode;
  promotion?: ProductPromotion | null;
  id: string;
  name: string;
  description: string | null;
  images: string[];
  price: number;
  deposit: number;
  pricingKind: PricingKind;
  pricingMode: PricingMode;
  basePeriodMinutes: number | null;
  enforceStrictTiers: boolean;
  stockKind: StockKind;
  quantity: number;
  trackUnits: boolean;
  bookingAttributeAxes: BookingAttributeAxis[] | null;
  taxSettings: ProductTaxSettings | null;
  tiers: Array<{ id: string; minDuration: number; discountPercent: number; displayOrder: number }>;
  rates: Rate[];
  seasonalPricings: SeasonalPricingConfig[];
}

export type PricingCatalog = Map<string, PricingCatalogProduct>;

/**
 * A customer's cart on exact instants. A date sent without an offset is on the
 * store's clock: it is read here, once, so opening hours, stock, the pickup day,
 * the price and the booking written all follow the same period. Null when a
 * date is none, or when a line does not end after it starts: a time the clocks
 * skip moves on, possibly past an end that was after it as written.
 */
export const toLineInstants = <Line extends { startDate: string; endDate: string }>(
  lines: readonly Line[],
  timezone: string | null | undefined,
): Line[] | null => {
  const dated = lines.map((line) => ({
    line,
    start: toStoreInstant(line.startDate, timezone),
    end: toStoreInstant(line.endDate, timezone),
  }));
  // A date that is none compares as false: refused with the periods turned around.
  if (!dated.every(({ start, end }) => end > start)) return null;
  return dated.map(({ line, start, end }) => ({
    ...line,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
  }));
};

/**
 * What the store's rule decides for a cart its customer books (the online
 * store, its promo check, the phone receptionist), over the cart's period:
 * its earliest start to its latest end. A customer never chooses it.
 */
export const storePickupDayUnbilled = (
  lines: ReadonlyArray<{ startDate: string; endDate: string }>,
  settings: Pick<StoreSettings, "timezone" | "pickupDayUnbilled"> | null | undefined,
): boolean =>
  lines.length > 0 &&
  shouldApplyPickupDayUnbilled({
    start: new Date(Math.min(...lines.map((line) => Date.parse(line.startDate)))),
    end: new Date(Math.max(...lines.map((line) => Date.parse(line.endDate)))),
    timezone: settings?.timezone,
    rule: settings?.pickupDayUnbilled,
  });

export interface PricingCatalogLineInput {
  productId: string;
  quantity: number;
  startDate: string;
  endDate: string;
  /**
   * The reservation does not bill its pickup day (`reservations.pickup_day_unbilled`):
   * an eligible line is priced over its billed window (`resolveBilledWindow`).
   */
  pickupDayUnbilled?: boolean;
}

export interface PricedCatalogLine {
  promotion?: AppliedProductPromotion | null;
  productId: string;
  quantity: number;
  pricingKind: PricingKind;
  /** Billed periods (always 1 for a fixed-price product). */
  duration: number;
  /** The calendar days billed when the pickup day is not; null when the physical period is. */
  billedWindow: BilledWindow | null;
  /** Effective price per unit for the whole rental (subtotal / quantity). */
  unitPrice: number;
  depositPerUnit: number;
  subtotal: number;
  originalSubtotal: number;
  savings: number;
  totalDeposit: number;
}

/** The product columns the catalog reads (a subset of the row, so fixtures stay small). */
export type PricingProductRow = Pick<
  typeof products.$inferSelect,
  | "id"
  | "name"
  | "description"
  | "images"
  | "price"
  | "deposit"
  | "pricingKind"
  | "pricingMode"
  | "basePeriodMinutes"
  | "enforceStrictTiers"
  | "stockKind"
  | "quantity"
  | "trackUnits"
  | "bookingAttributeAxes"
  | "taxSettings"
> & { promotion?: ProductPromotion | null };
export type PricingTierRow = Pick<
  typeof productPricingTiers.$inferSelect,
  "id" | "minDuration" | "discountPercent" | "displayOrder" | "period" | "price"
>;
export type SeasonalPricingRow = Pick<
  typeof productSeasonalPricing.$inferSelect,
  "id" | "productId" | "name" | "startDate" | "endDate" | "price"
>;
export type SeasonalPricingTierRow = Pick<
  typeof productSeasonalPricingTiers.$inferSelect,
  | "id"
  | "seasonalPricingId"
  | "minDuration"
  | "discountPercent"
  | "displayOrder"
  | "period"
  | "price"
>;

/** Seasonal rows → engine configs, grouped by product (same mapping as the cart resolver). */
export const buildSeasonalPricingConfigs = (
  seasonalRows: SeasonalPricingRow[],
  tierRows: SeasonalPricingTierRow[],
): Map<string, SeasonalPricingConfig[]> => {
  const tiersBySeasonalPricingId = new Map<string, SeasonalPricingTierRow[]>();
  for (const tier of tierRows) {
    const tiers = tiersBySeasonalPricingId.get(tier.seasonalPricingId) || [];
    tiers.push(tier);
    tiersBySeasonalPricingId.set(tier.seasonalPricingId, tiers);
  }

  const byProductId = new Map<string, SeasonalPricingConfig[]>();
  for (const seasonalPricing of seasonalRows) {
    const tiers = tiersBySeasonalPricingId.get(seasonalPricing.id) || [];
    const current = byProductId.get(seasonalPricing.productId) || [];

    current.push({
      id: seasonalPricing.id,
      name: seasonalPricing.name,
      startDate: seasonalPricing.startDate,
      endDate: seasonalPricing.endDate,
      basePrice: Number(seasonalPricing.price),
      tiers: tiers.flatMap((tier) =>
        tier.minDuration !== null && tier.discountPercent !== null
          ? [
              {
                id: tier.id,
                minDuration: tier.minDuration,
                discountPercent: Number(tier.discountPercent),
                displayOrder: tier.displayOrder ?? 0,
              },
            ]
          : [],
      ),
      rates: tiers.flatMap((tier) =>
        tier.period !== null && tier.price !== null
          ? [
              {
                id: tier.id,
                period: tier.period,
                price: Number(tier.price),
                displayOrder: tier.displayOrder ?? 0,
              },
            ]
          : [],
      ),
    });

    byProductId.set(seasonalPricing.productId, current);
  }

  return byProductId;
};

/** Product row + its tier rows → catalog entry (same normalization as checkout used inline). */
export const toPricingCatalogProduct = (
  product: PricingProductRow,
  tierRows: PricingTierRow[],
  seasonalPricings: SeasonalPricingConfig[],
): PricingCatalogProduct => ({
  id: product.id,
  name: product.name,
  description: product.description ?? null,
  images: product.images ?? [],
  price: Number(product.price),
  deposit: Number(product.deposit || 0),
  pricingKind: product.pricingKind,
  pricingMode: product.pricingMode,
  basePeriodMinutes: product.basePeriodMinutes ?? null,
  enforceStrictTiers: product.enforceStrictTiers ?? false,
  stockKind: product.stockKind,
  quantity: product.quantity,
  trackUnits: product.trackUnits,
  bookingAttributeAxes: product.bookingAttributeAxes ?? null,
  taxSettings: product.taxSettings ?? null,
  promotion: product.promotion ?? null,
  tiers: tierRows.map((tier) => ({
    id: tier.id,
    minDuration: tier.minDuration ?? 1,
    discountPercent: Number(tier.discountPercent ?? 0),
    displayOrder: tier.displayOrder || 0,
  })),
  rates: tierRows.flatMap((tier, index) =>
    typeof tier.period === "number" && tier.period > 0 && typeof tier.price === "string"
      ? [
          {
            id: tier.id,
            period: tier.period,
            price: Number(tier.price),
            displayOrder: tier.displayOrder ?? index,
          },
        ]
      : [],
  ),
  seasonalPricings,
});

/**
 * Price one cart line from the catalog entry, without the product's
 * promotion. Fixed-price products ignore the duration; everything else goes
 * through the seasonal-aware engine (which handles legacy tiers, rate-based
 * and strict tiers). The dashboard's edit prices a line again this way, then
 * applies the promotion the line recorded, not today's (slice 11).
 */
export const priceRegularCatalogLine = (
  product: PricingCatalogProduct,
  line: PricingCatalogLineInput,
): PricedCatalogLine => {
  if (product.pricingKind === "fixed") {
    const fixed = calculateFixedPrice(
      { basePrice: product.price, deposit: product.deposit, pricingMode: product.pricingMode },
      line.quantity,
    );
    return {
      productId: product.id,
      quantity: line.quantity,
      pricingKind: product.pricingKind,
      duration: 1,
      billedWindow: null,
      unitPrice: fixed.effectivePricePerUnit,
      depositPerUnit: product.deposit,
      subtotal: fixed.subtotal,
      originalSubtotal: fixed.originalSubtotal,
      savings: fixed.savings,
      totalDeposit: fixed.deposit,
    };
  }

  const billedWindow = resolveBilledWindow({
    start: line.startDate,
    end: line.endDate,
    timezone: product.timezone,
    pickupDayUnbilled: line.pickupDayUnbilled,
    product,
  });
  const seasonal = calculateSeasonalAwarePrice(
    {
      timezone: product.timezone,
      basePrice: product.price,
      basePeriodMinutes: product.basePeriodMinutes,
      deposit: product.deposit,
      pricingKind: product.pricingKind,
      pricingMode: product.pricingMode,
      enforceStrictTiers: product.enforceStrictTiers,
      durationRounding: product.durationRounding,
      tiers: product.tiers,
      rates: product.rates,
    },
    product.seasonalPricings,
    line.startDate,
    line.endDate,
    line.quantity,
    billedWindow,
  );

  return {
    productId: product.id,
    quantity: line.quantity,
    pricingKind: product.pricingKind,
    duration: billedWindow
      ? billedWindowDuration(billedWindow, product.pricingMode)
      : calculateDuration(line.startDate, line.endDate, product.pricingMode),
    billedWindow,
    unitPrice: seasonal.subtotal / Math.max(1, line.quantity),
    depositPerUnit: product.deposit,
    subtotal: seasonal.subtotal,
    originalSubtotal: seasonal.originalSubtotal,
    savings: seasonal.savings,
    totalDeposit: seasonal.deposit,
  };
};

export const priceCatalogLine = (
  product: PricingCatalogProduct,
  line: PricingCatalogLineInput,
  now?: Date,
): PricedCatalogLine => {
  const regular = priceRegularCatalogLine(product, line);
  const discounted = applyProductPromotion(
    regular.subtotal,
    product.promotion,
    product.promotionTimezone ?? product.timezone,
    now,
  );
  if (!discounted.promotion) return regular;
  return {
    ...regular,
    subtotal: discounted.subtotal,
    unitPrice: discounted.subtotal / Math.max(1, line.quantity),
    originalSubtotal: discounted.promotion.originalSubtotal,
    savings: discounted.promotion.discountAmount,
    promotion: discounted.promotion,
  };
};
