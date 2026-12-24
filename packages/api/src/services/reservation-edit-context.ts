import { ORPCError } from "@orpc/server";
import { and, eq, exists, gte, inArray, ne, or } from "drizzle-orm";

import {
  db,
  excludeTestReservations,
  getBlockingReservationStatuses,
  getEffectiveProductQuantities,
  products,
  reservationItems,
  reservations,
  stores,
} from "@louez/db";
import type { LegMethod, ProductDeliveryMode } from "@louez/types";
import {
  getRentalPaid,
  isMarketplaceBooking,
  normalizeCurrency,
  storePromotionTimezone,
  storeTimezone,
  type SeasonalPricingConfig,
} from "@louez/utils";

import {
  buildSeasonalPricingConfigs,
  toPricingCatalogProduct,
  type PricingProductRow,
  type SeasonalPricingRow,
  type SeasonalPricingTierRow,
} from "./catalogue-line-pricing";
import { isPromoCodeDiscount } from "./pricing-facts";
import { isReservationEditable } from "./reservation-editable";
import { ACTIVE_RETURNS, splitByReturns } from "./returned-stock";
import { reservationEditToken } from "./util.reservation-edit";

const AVAILABILITY_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

interface RawTier {
  id: string;
  minDuration: number | null;
  discountPercent: string | null;
  period: number | null;
  price: string | null;
  displayOrder: number | null;
}

type RawSeasonalPricing = SeasonalPricingRow & { tiers: SeasonalPricingTierRow[] };

/** A product row as the edit reads it, with its tiers and its seasons. */
type RawProduct = PricingProductRow & {
  deliveryMode: ProductDeliveryMode;
  pricingTiers: RawTier[];
  seasonalPricings: RawSeasonalPricing[];
  tulipMapping?: { productId: string } | null;
};

function toLegMethod(value: string | null): LegMethod {
  return value === "address" ? "address" : "store";
}

/**
 * Tier-based fields (minDuration, discountPercent) and rate-based fields
 * (period, price) together, so the edit form prices every pricing mode.
 */
function mapPricingTiers(tiers: RawTier[]) {
  return tiers.map((tier, index) => ({
    id: tier.id,
    minDuration: tier.minDuration ?? 1,
    discountPercent: parseFloat(tier.discountPercent ?? "0"),
    period: tier.period ?? null,
    price: tier.price !== null ? parseFloat(tier.price) : null,
    displayOrder: tier.displayOrder ?? index,
  }));
}

function mapSeasonalPricings(seasonalPricings: RawSeasonalPricing[]): SeasonalPricingConfig[] {
  return seasonalPricings.map((sp) => ({
    id: sp.id,
    name: sp.name,
    startDate: sp.startDate,
    endDate: sp.endDate,
    basePrice: parseFloat(sp.price),
    tiers: sp.tiers
      .filter((t) => t.minDuration !== null)
      .map((t, i) => ({
        id: t.id,
        minDuration: t.minDuration ?? 1,
        discountPercent: parseFloat(t.discountPercent ?? "0"),
        displayOrder: t.displayOrder ?? i,
      })),
    rates: sp.tiers
      .filter(
        (t): t is SeasonalPricingTierRow & { period: number; price: string } =>
          typeof t.period === "number" && t.period > 0 && typeof t.price === "string",
      )
      .map((t, i) => ({
        id: t.id,
        period: t.period,
        price: parseFloat(t.price),
        displayOrder: t.displayOrder ?? i,
      })),
  }));
}

function mapProduct(p: RawProduct, promotionTimezone: string) {
  return {
    id: p.id,
    name: p.name,
    price: p.price,
    deposit: p.deposit ?? "0",
    images: p.images ?? [],
    quantity: p.quantity,
    stockKind: p.stockKind,
    deliveryMode: p.deliveryMode,
    pricingKind: p.pricingKind,
    pricingMode: p.pricingMode,
    basePeriodMinutes: p.basePeriodMinutes,
    enforceStrictTiers: p.enforceStrictTiers,
    // The form's preview totals the lines with the tax engine, as the edit does.
    taxSettings: p.taxSettings,
    tulipInsurable: Boolean(p.tulipMapping?.productId),
    pricingTiers: mapPricingTiers(p.pricingTiers),
    seasonalPricings: mapSeasonalPricings(p.seasonalPricings),
    // Its axes' names, to read a line's chosen options ("Pointure : 38").
    bookingAttributeAxes: p.bookingAttributeAxes ?? null,
    // The product as the server's catalogue holds it (`loadPricingCatalog`):
    // the form prices a line the edit adds with it, as the server does.
    catalogue: {
      ...toPricingCatalogProduct(
        p,
        p.pricingTiers,
        buildSeasonalPricingConfigs(
          p.seasonalPricings,
          p.seasonalPricings.flatMap((season) => season.tiers),
        ).get(p.id) ?? [],
      ),
      promotionTimezone,
    },
  };
}

/** Other reservations that can hold stock, for the form's availability warnings. */
async function getActiveReservations(
  storeId: string,
  excludeReservationId: string,
  pendingBlocksAvailability: boolean,
) {
  const lookbackStart = new Date(Date.now() - AVAILABILITY_LOOKBACK_MS);
  const blockingStatuses = getBlockingReservationStatuses(pendingBlocksAvailability);

  const activeReservations = await db.query.reservations.findMany({
    where: and(
      eq(reservations.storeId, storeId),
      ne(reservations.id, excludeReservationId),
      inArray(reservations.status, blockingStatuses),
      // A test reservation holds no stock.
      excludeTestReservations(),
      or(
        gte(reservations.endDate, lookbackStart),
        exists(
          db
            .select({ id: reservationItems.id })
            .from(reservationItems)
            .innerJoin(products, eq(reservationItems.productId, products.id))
            .where(
              and(
                eq(reservationItems.reservationId, reservations.id),
                eq(products.storeId, storeId),
                eq(products.stockKind, "consumable"),
              ),
            ),
        ),
      ),
    ),
    with: {
      items: {
        columns: { productId: true, quantity: true, consumedQuantity: true },
        with: { product: { columns: { stockKind: true } }, returns: ACTIVE_RETURNS },
      },
    },
    columns: { id: true, startDate: true, endDate: true, status: true },
  });

  // What came back early is free from its return (S7).
  return activeReservations.flatMap((reservation) =>
    splitByReturns({
      ...reservation,
      items: reservation.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        consumedQuantity: item.consumedQuantity,
        stockKind: item.product?.stockKind ?? "returnable",
        returns: item.returns,
      })),
    }),
  );
}

/**
 * Everything the reservation edit form needs that changes with the
 * reservation or the catalogue. Store-level configuration (currency, delivery,
 * insurance) is loaded by the page itself.
 */
export async function getDashboardReservationEditContext(params: {
  reservationId: string;
  storeId: string;
}) {
  const { reservationId, storeId } = params;

  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)),
    with: {
      activity: {
        columns: { id: true, metadata: true },
        orderBy: (activity, { desc }) => [desc(activity.createdAt)],
      },
      customer: {
        columns: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          customerType: true,
          companyName: true,
        },
      },
      // Read for what settles the rental (`getRentalPaid`), as the payment section reads it.
      payments: {
        columns: {
          id: true,
          amount: true,
          currency: true,
          type: true,
          method: true,
          status: true,
          refundOfPaymentId: true,
          stripeRefundId: true,
          stripePaymentIntentId: true,
          stripeCheckoutSessionId: true,
        },
      },
      items: {
        with: {
          product: {
            with: {
              pricingTiers: true,
              seasonalPricings: { with: { tiers: true } },
              tulipMapping: { columns: { productId: true } },
            },
          },
        },
      },
    },
  });

  if (!reservation) {
    throw new ORPCError("NOT_FOUND", { message: "errors.reservationNotFound" });
  }

  // The edit page opens only what the edit itself accepts (slice 8a).
  if (!isReservationEditable(reservation.status)) {
    return { editable: false as const };
  }

  const [availableProducts, [existingReservations, storeSettings]] = await Promise.all([
    db.query.products.findMany({
      where: and(eq(products.storeId, storeId), eq(products.status, "active")),
      with: {
        pricingTiers: true,
        seasonalPricings: { with: { tiers: true } },
        tulipMapping: { columns: { productId: true } },
      },
      // Storefront catalog order, with a predictable alphabetical fallback
      // for stores that never configured displayOrder
      orderBy: (products, { asc }) => [asc(products.displayOrder), asc(products.name)],
    }),
    db.query.stores
      .findFirst({ where: eq(stores.id, storeId), columns: { settings: true } })
      .then(
        async (store) =>
          [
            await getActiveReservations(
              storeId,
              reservationId,
              store?.settings?.pendingBlocksAvailability ?? true,
            ),
            store?.settings,
          ] as const,
      ),
  ]);

  const storeCurrency = normalizeCurrency(storeSettings?.currency);
  const promotionTimezone = storePromotionTimezone(storeSettings?.timezone);

  const effectiveQuantities = await getEffectiveProductQuantities(
    db,
    Array.from(
      new Set([
        ...availableProducts.map((product) => product.id),
        ...reservation.items.flatMap((item) => (item.product ? [item.product.id] : [])),
      ]),
    ),
  );
  const withEffectiveQuantity = <T extends { id: string; trackUnits: boolean; quantity: number }>(
    product: T,
  ): T => ({
    ...product,
    quantity: product.trackUnits ? (effectiveQuantities.get(product.id) ?? 0) : product.quantity,
  });

  return {
    editable: true as const,
    // The server's instant: a line the edit adds takes the promotion in force at it.
    pricedAt: new Date(),
    activity: reservation.activity,
    reservation: {
      id: reservation.id,
      number: reservation.number,
      status: reservation.status,
      updatedAt: reservation.updatedAt,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      // Frozen at creation: only the store's edit changes it.
      pickupDayUnbilled: reservation.pickupDayUnbilled,
      // The zone its price counts its days in, until its dates change.
      pricingTimezone: storeTimezone(reservation.pricingTimezone ?? storeSettings?.timezone),
      // A marketplace booking bills its pickup day: the edit never stops billing it.
      marketplaceBooking: isMarketplaceBooking(reservation),
      subtotalAmount: reservation.subtotalAmount,
      depositAmount: reservation.depositAmount,
      totalAmount: reservation.totalAmount,
      // What settles the rental now, in the reservation's currency, as the payment section reads it.
      rentalPaid: getRentalPaid(
        reservation.payments,
        normalizeCurrency(reservation.currency, storeCurrency),
      ),
      deliveryFee: reservation.deliveryFee,
      discountAmount: reservation.discountAmount,
      isPromoCodeDiscount: isPromoCodeDiscount(reservation),
      taxDisplayMode: reservation.taxDisplayMode,
      // Its delivery's rate, kept when the store turned its taxes off since.
      taxRate: reservation.taxRate,
      // The reservation as the form loads it: the edit applies to it or is refused.
      editToken: reservationEditToken(reservation, reservation.items),
      tulipInsuranceOptIn: reservation.tulipInsuranceOptIn,
      tulipInsuranceAmount: reservation.tulipInsuranceAmount,
      delivery: {
        outboundMethod: toLegMethod(reservation.outboundMethod),
        returnMethod: toLegMethod(reservation.returnMethod),
        pickupLocationId: reservation.pickupLocationId,
        returnLocationId: reservation.returnLocationId,
        pickupLocationSnapshot: reservation.pickupLocationSnapshot,
        returnLocationSnapshot: reservation.returnLocationSnapshot,
        deliveryAddress: reservation.deliveryAddress,
        deliveryCity: reservation.deliveryCity,
        deliveryPostalCode: reservation.deliveryPostalCode,
        deliveryCountry: reservation.deliveryCountry,
        deliveryLatitude: reservation.deliveryLatitude,
        deliveryLongitude: reservation.deliveryLongitude,
        deliveryDistanceKm: reservation.deliveryDistanceKm,
        deliveryFee: reservation.deliveryFee,
        deliveryFeeManual: reservation.deliveryFeeManual,
        returnAddress: reservation.returnAddress,
        returnCity: reservation.returnCity,
        returnPostalCode: reservation.returnPostalCode,
        returnCountry: reservation.returnCountry,
        returnLatitude: reservation.returnLatitude,
        returnLongitude: reservation.returnLongitude,
        returnDistanceKm: reservation.returnDistanceKm,
      },
      items: reservation.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        quantity: item.quantity,
        consumedQuantity: item.consumedQuantity,
        unitPrice: item.unitPrice,
        depositPerUnit: item.depositPerUnit,
        totalPrice: item.totalPrice,
        // The rate a line the edit leaves as it was keeps (slice 11).
        taxRate: item.taxRate,
        isCustomItem: item.isCustomItem,
        // Tells the insurance's line from one the store typed under its name.
        taxExempt: item.taxExempt,
        pricingBreakdown: item.pricingBreakdown,
        // Covered by the Tulip contract; null for a line saved before the choice was recorded.
        tulipInsured: item.tulipInsured,
        productSnapshot: item.productSnapshot,
        product: item.product
          ? mapProduct(withEffectiveQuantity(item.product), promotionTimezone)
          : null,
      })),
      // Shown as the creation shows it (its initials, name and e-mail),
      // never changed by an edit.
      customer: {
        id: reservation.customer.id,
        firstName: reservation.customer.firstName,
        lastName: reservation.customer.lastName,
        email: reservation.customer.email,
        phone: reservation.customer.phone,
        customerType: reservation.customer.customerType,
        companyName: reservation.customer.companyName,
      },
    },
    availableProducts: availableProducts.map((product) =>
      mapProduct(withEffectiveQuantity(product), promotionTimezone),
    ),
    existingReservations,
  };
}

export type DashboardReservationEditContext = Awaited<
  ReturnType<typeof getDashboardReservationEditContext>
>;
