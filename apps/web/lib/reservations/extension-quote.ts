import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  reservations,
  reservationItems,
  productUnits,
  getBlockingReservationStatuses,
  buildUnitRentableDuringPredicate,
  findBusyUnitIds,
  lockReservationInTransaction,
  runReservationTransaction,
  type Transaction,
} from "@louez/db";
import { ACTIVE_RETURNS, outstandingOf } from "@louez/api/services";
import { loadPricingCatalog } from "@louez/api/services/pricing-catalog";
import {
  NOT_RECORDED,
  recordedPromotion,
  recordedTaxDisplayMode,
  taxSettingsForRepricing,
} from "@louez/api/services/pricing-facts";
import type { BusinessHours } from "@louez/types";
import {
  billedWindowMinutes,
  isInLegacyClosureSpan,
  isLegacyTimedClosure,
  isWithinBusinessHours,
  storePromotionTimezone,
  toStoreDateTime,
  toStoreInstant,
} from "@louez/utils";
import { validateRentalDuration } from "./validate-rental-window";
import {
  lockReservationProducts,
  reserveInventory,
} from "@louez/api/services/reservation-inventory";
import {
  computeReservationTotals,
  getReservationItemTaxFields,
  priceCart,
} from "@louez/api/services/price-cart";
import { usesStripeConnect } from "@louez/payments/collector";
import {
  getExtensionAttempt,
  type ExtensionAttempt,
  type ExtensionPreview,
  type ExtensionReason,
} from "./extension.types";
import { reservationCurrency } from "./payment-billing-facts";
import { getRentalPaid } from "./util.payment-status";

export class ExtensionError extends Error {}
export const money = (value: number | null): string | null =>
  value === null ? null : value.toFixed(2);
export const cents = (value: number | string) => Math.round(Number(value) * 100);

const readExtensionReservation = async (
  tx: Transaction,
  storeId: string,
  reservationId: string,
  customerId?: string,
) => {
  const reservation = await tx.query.reservations.findFirst({
    where: and(
      eq(reservations.id, reservationId),
      eq(reservations.storeId, storeId),
      customerId ? eq(reservations.customerId, customerId) : undefined,
    ),
    with: {
      store: true,
      customer: true,
      payments: true,
      activity: true,
      items: {
        orderBy: [reservationItems.id],
        with: { assignedUnits: true, returns: ACTIVE_RETURNS },
      },
    },
  });
  if (!reservation) throw new ExtensionError("notFound");
  return reservation;
};
export type ExtensionReservation = Awaited<ReturnType<typeof readExtensionReservation>>;

/**
 * The reservation's row locked alone, then the reservation read: for a
 * transaction that locks no product. One that quotes or checks the stock runs
 * in `runExtensionQuote`.
 */
export const loadExtensionReservation = async (
  tx: Transaction,
  storeId: string,
  reservationId: string,
  customerId?: string,
) => {
  await tx
    .select({ id: reservations.id })
    .from(reservations)
    .where(
      and(
        eq(reservations.id, reservationId),
        eq(reservations.storeId, storeId),
        customerId ? eq(reservations.customerId, customerId) : undefined,
      ),
    )
    .for("update");
  return readExtensionReservation(tx, storeId, reservationId, customerId);
};

/**
 * A transaction that quotes an extension, and may write it: the owner entry of
 * `@louez/db`, which locks the reservation's products by id, then the
 * reservation (`lockReservationInTransaction`), before `work` reads it. The
 * quote's stock check then locks the units. A product added to the reservation
 * meanwhile starts the whole transaction over, three runs in all, then
 * `ReservationChangeBusyError`; `work` holds no outside effect.
 */
export const runExtensionQuote = <T>(
  scope: { storeId: string; reservationId: string; customerId?: string },
  work: (tx: Transaction, reservation: ExtensionReservation) => Promise<T>,
) =>
  runReservationTransaction(
    async (tx, owner) => {
      const { storeId, reservationId, customerId } = scope;
      await lockReservationInTransaction(owner, { storeId, reservationId });
      return work(tx, await readExtensionReservation(tx, storeId, reservationId, customerId));
    },
    { reservationId: scope.reservationId },
  );

export const extensionFingerprint = (reservation: ExtensionReservation) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        status: reservation.status,
        start: reservation.startDate,
        end: reservation.endDate,
        total: reservation.totalAmount,
        subtotal: reservation.subtotalAmount,
        deposit: reservation.depositAmount,
        tax: reservation.taxRate,
        discount: reservation.discountAmount,
        insurance: reservation.tulipContractId,
        insuranceOptIn: reservation.tulipInsuranceOptIn,
        returnMethod: reservation.returnMethod,
        returnLocationId: reservation.returnLocationId,
        items: reservation.items.map((item) => {
          const { quantity: outstanding } = outstandingOf(item);
          return {
            id: item.id,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
            taxRate: item.taxRate,
            combinationKey: item.combinationKey,
            selectedAttributes: item.selectedAttributes,
            units: item.assignedUnits.map((unit) => unit.productUnitId).sort(),
            // A return recorded after the quote changes what the extension
            // charges. Named only when one stands: a line with nothing back
            // keeps the fingerprint its open checkout was quoted with.
            ...(outstanding < item.quantity ? { outstanding } : {}),
          };
        }),
      }),
    )
    .digest("hex");

export const parseExtensionEnd = (value: string, timezone: string): Date => {
  const end = toStoreInstant(value, timezone);
  if (
    !Number.isFinite(end.getTime()) ||
    end.getTime() > 2147483647000 ||
    toStoreDateTime(end, timezone) !== value.replace("T", " ")
  )
    throw new ExtensionError("invalidDate");
  return end;
};

export const extensionManualReason = (
  reservation: ExtensionReservation,
  end: Date,
  now = new Date(),
): ExtensionReason | null => {
  if (reservation.store.settings?.automaticExtensions === false) return "disabled";
  if (reservation.endDate <= now) return "overdue";
  if (
    reservation.tulipInsuranceOptIn ||
    reservation.tulipContractId ||
    Number(reservation.tulipInsuranceAmount) > 0
  )
    return "insurance";
  if (reservation.returnMethod === "address") return "delivery";
  if (reservation.returnLocationId) return "location";
  if (reservation.source === "marketplace") return "manualPrice";
  if (
    Number(reservation.discountAmount) > 0 ||
    reservation.promoCodeId ||
    reservation.items.some(
      (item) => item.isCustomItem || !item.productId || item.pricingBreakdown?.isManualOverride,
    )
  )
    return "manualPrice";
  // The shared reading of "paid": a manual refund is subtracted once, and a
  // Stripe refund row never is, even linked to its charge — that charge is
  // already net. Only what was paid in the reservation's currency has paid it.
  const paid = getRentalPaid(
    reservation.payments,
    reservationCurrency(reservation.currency, reservation.store.settings ?? null),
  );
  if (cents(paid) < cents(reservation.totalAmount)) return "unpaid";
  if (
    Number(reservation.depositAmount) > 0 &&
    (["released", "captured", "failed"].includes(reservation.depositStatus ?? "") ||
      (reservation.depositStatus === "authorized" &&
        (!reservation.depositAuthorizationExpiresAt ||
          end >= reservation.depositAuthorizationExpiresAt)))
  )
    return "deposit";
  return null;
};

export const checkExtensionInventory = async (
  tx: Transaction,
  reservation: ExtensionReservation,
  end: Date,
) => {
  const ids = reservation.items.flatMap((item) => (item.productId ? [item.productId] : []));
  const lockedProductsById = await lockReservationProducts(tx, reservation.storeId, ids);
  const blockingStatuses = getBlockingReservationStatuses(
    reservation.store.settings?.pendingBlocksAvailability ?? true,
  );
  const turnoverBufferMinutes = reservation.store.settings?.turnoverBufferMinutes ?? 0;
  // What each line still has out: what came back before the rest is not
  // extended, and asks nothing of the stock (S7).
  const items = reservation.items.flatMap((item) => {
    const outstanding = outstandingOf(item);
    return outstanding.quantity > 0 ? [{ ...item, ...outstanding }] : [];
  });
  const stock = await reserveInventory({
    tx,
    storeId: reservation.storeId,
    lockedProductsById,
    lines: items.flatMap((item) =>
      item.productId
        ? [
            {
              lineId: item.id,
              productId: item.productId,
              quantity: item.quantity,
              selectedAttributes: item.selectedAttributes ?? undefined,
              combinationKey: item.combinationKey,
              // A line stored with no combination is served by any unit that
              // matches what it chose, as every writer stored it.
              pooled: item.combinationKey === null,
              assignedUnitIds: item.assignedUnits.flatMap((unit) =>
                unit.productUnitId ? [unit.productUnitId] : [],
              ),
            },
          ]
        : [],
    ),
    window: { start: reservation.startDate, end },
    blockingStatuses,
    turnoverBufferMinutes,
    excludeReservationId: reservation.id,
    skipConsumableCheck: true,
  });
  // A booking the store composed without a product's required accessory cannot
  // be extended as a cart: another date changes nothing, the store has to look.
  if (!stock.ok)
    throw new ExtensionError(
      stock.details?.code === "required_accessories_missing" ? "manualRequired" : "unavailable",
    );
  for (const item of items) {
    const ids = item.assignedUnits.flatMap((unit) =>
      unit.productUnitId ? [unit.productUnitId] : [],
    );
    if (item.assignedUnits.some((unit) => !unit.productUnitId))
      throw new ExtensionError("unavailable");
    if (!ids.length) continue;
    await tx
      .select({ id: productUnits.id })
      .from(productUnits)
      .where(inArray(productUnits.id, ids))
      .orderBy(productUnits.id)
      .for("update");
    const rentable = await tx
      .select({ id: productUnits.id })
      .from(productUnits)
      .where(
        and(
          inArray(productUnits.id, ids),
          buildUnitRentableDuringPredicate(tx, reservation.startDate, end),
        ),
      );
    if (rentable.length !== ids.length) throw new ExtensionError("unavailable");
    const busy = await findBusyUnitIds(tx, {
      unitIds: ids,
      start: reservation.startDate,
      end,
      blockingStatuses,
      turnoverBufferMinutes,
      excludeReservationItemId: item.id,
    });
    if (busy.size) throw new ExtensionError("unavailable");
  }
};

/**
 * Whether the store is open to take the gear back at `end`. Closures saved
 * with their mode follow the shared rules; an old timed closure (no mode) is
 * one block from its start date and time to its end date and time, as prod
 * read it here: « 20 Dec 14:00 → 22 Dec 10:00 » refuses a return on the 21st.
 */
export const isExtensionReturnOpen = (
  end: Date,
  businessHours: BusinessHours | undefined,
  timezone = "UTC",
) => {
  if (!businessHours?.enabled) return true;
  const closures = businessHours.closurePeriods ?? [];
  const current = closures.filter((period) => !isLegacyTimedClosure(period));
  if (!isWithinBusinessHours(end, { ...businessHours, closurePeriods: current }, timezone).valid)
    return false;
  return !closures.some((period) => isInLegacyClosureSpan(end, period, timezone));
};

export const quoteExtension = async (
  tx: Transaction,
  reservation: ExtensionReservation,
  end: Date,
  ignoreAttemptId?: string,
): Promise<{ preview: ExtensionPreview; plan?: ExtensionAttempt["plan"] }> => {
  if (!["confirmed", "ongoing"].includes(reservation.status))
    throw new ExtensionError("invalidStatus");
  if (!(end > reservation.endDate) || !(end > new Date())) throw new ExtensionError("invalidDate");
  const pending = reservation.activity.some((row) => {
    if (row.id === ignoreAttemptId) return false;
    const attempt = getExtensionAttempt(row.metadata);
    return attempt?.status === "checkout" && attempt.expiresMs > Date.now();
  });
  if (pending) throw new ExtensionError("pending");
  const settings = reservation.store.settings;
  const maxDays = settings?.maxExtensionDays;
  const firstEnd = Math.min(
    reservation.endDate.getTime(),
    ...reservation.activity.flatMap((row) => {
      const attempt = getExtensionAttempt(row.metadata);
      return attempt?.status === "confirmed" ? [new Date(attempt.originalEndDate).getTime()] : [];
    }),
  );
  if (maxDays && end.getTime() - firstEnd > maxDays * 86400000) throw new ExtensionError("tooLong");
  if (!isExtensionReturnOpen(end, settings?.businessHours, settings?.timezone ?? "UTC"))
    throw new ExtensionError("closed");
  const duration = validateRentalDuration({
    window: { start: reservation.startDate, end },
    settings,
    hasDurationProduct: true,
  });
  if (!duration.ok) throw new ExtensionError("tooLong");
  const manualReason = extensionManualReason(reservation, end);
  if (manualReason) return { preview: { mode: "manual", reason: manualReason } };
  const productIds = reservation.items.flatMap((item) => (item.productId ? [item.productId] : []));
  await lockReservationProducts(tx, reservation.storeId, productIds);
  const catalog = await loadPricingCatalog(tx, {
    storeId: reservation.storeId,
    productIds,
    timezone: reservation.pricingTimezone ?? settings?.timezone,
    promotionTimezone: storePromotionTimezone(settings?.timezone),
    durationRounding: settings?.durationRounding,
  });
  // Priced as booked, in the time zone it was, the pickup day billed or not as
  // the reservation froze it: the new return moves the billed end to the
  // midnight after it, so the supplement is the days added and nothing else.
  const price = (date: Date, quantityOf: (index: number) => number) =>
    priceCart({
      catalog,
      lines: reservation.items.flatMap((item, index) =>
        item.productId
          ? [
              {
                productId: item.productId,
                quantity: quantityOf(index),
                startDate: reservation.startDate.toISOString(),
                endDate: date.toISOString(),
                pickupDayUnbilled: reservation.pickupDayUnbilled,
              },
            ]
          : [],
      ),
    });
  const original = price(reservation.endDate, (index) => reservation.items[index]?.quantity ?? 0);
  // Only what is still out is extended (S7): what came back keeps its booked
  // price, and the added time is charged on the rest. A line with nothing out
  // keeps its price as it is (priced with one unit, the result unused).
  const outstanding = reservation.items.map((item) => outstandingOf(item).quantity);
  const outstandingAt = (date: Date) =>
    price(date, (index) => Math.max(1, outstanding[index] ?? 0));
  const outstandingBefore = outstandingAt(reservation.endDate);
  const outstandingAfter = outstandingAt(end);
  if (!original.ok || !outstandingBefore.ok || !outstandingAfter.ok)
    return { preview: { mode: "manual", reason: "manualPrice" } };
  const extendedLines = original.cart.lines.map((line, index) => {
    const out = outstanding[index] ?? 0;
    const before = outstandingBefore.cart.lines[index];
    const after = outstandingAfter.cart.lines[index];
    if (!before || !after || out === line.quantity) return after ?? line;
    if (out === 0) return line;
    // The booked price of the whole line, plus what the added time costs the part still out.
    const added = (pick: (priced: typeof line) => number) =>
      (cents(pick(line)) + cents(pick(after)) - cents(pick(before))) / 100;
    const subtotal = added((priced) => priced.subtotal);
    return {
      ...after,
      quantity: line.quantity,
      subtotal,
      unitPrice: subtotal / line.quantity,
      originalSubtotal: added((priced) => priced.originalSubtotal),
      savings: added((priced) => priced.savings),
      totalDeposit: line.totalDeposit,
      depositPerUnit: line.depositPerUnit,
    };
  });
  // Priced in the mode the reservation was priced in, when it recorded one
  // (slice 10): the added days mean what the booked ones meant. Recorded
  // before tax while the store has turned taxes off, it cannot be: the
  // store extends it by hand.
  const recordedMode = recordedTaxDisplayMode(reservation);
  if (recordedMode === "exclusive" && !settings?.tax?.enabled) {
    return { preview: { mode: "manual", reason: "manualPrice" } };
  }
  const taxSettings = taxSettingsForRepricing(
    settings?.tax,
    recordedMode === NOT_RECORDED ? null : recordedMode,
  );
  const totals = (lines: typeof original.cart.lines) =>
    computeReservationTotals({
      lines,
      insuranceAmount: 0,
      discountAmount: 0,
      deliveryFee: Number(reservation.deliveryFee ?? 0),
      totalDeposit: Number(reservation.depositAmount),
      taxSettings,
      currency: reservationCurrency(reservation.currency, settings ?? null),
    });
  const originalTotals = totals(original.cart.lines);
  if (
    original.cart.lines.some(
      (line, index) => cents(line.subtotal) !== cents(reservation.items[index].totalPrice),
    ) ||
    cents(originalTotals.total) !== cents(reservation.totalAmount)
  )
    return { preview: { mode: "manual", reason: "manualPrice" } };
  const next = totals(extendedLines);
  if (!Number.isFinite(next.total) || next.total > 99999999.99) throw new ExtensionError("tooLong");
  const supplement = (cents(next.total) - cents(reservation.totalAmount)) / 100;
  if (supplement < 0) return { preview: { mode: "manual", reason: "manualPrice" } };
  // Paid online through Stripe Connect only, which also gives it back from here.
  if (supplement > 0 && !usesStripeConnect(reservation.store))
    return { preview: { mode: "manual", reason: "unpaid" } };
  await checkExtensionInventory(tx, reservation, end);
  const plan: ExtensionAttempt["plan"] = {
    subtotalAmount: next.subtotal.toFixed(2),
    totalAmount: next.total.toFixed(2),
    subtotalExclTax: money(next.subtotalExclTax),
    taxAmount: money(next.taxAmount),
    taxRate: money(next.taxRate),
    // A recorded fact is the one these amounts were computed with (slice 9).
    taxDisplayMode: next.displayMode,
    items: extendedLines.map((line, index) => {
      const tax = getReservationItemTaxFields(next, line, index);
      const product = catalog.get(line.productId);
      if (!product) throw new ExtensionError("unavailable");
      const recordsPromotion = recordedPromotion(reservation.items[index]) !== NOT_RECORDED;
      return {
        id: reservation.items[index].id,
        pricingBreakdown: {
          basePrice: product.price,
          effectivePrice: line.unitPrice,
          duration: line.duration,
          durationMinutes: line.billedWindow
            ? billedWindowMinutes(line.billedWindow)
            : (end.getTime() - reservation.startDate.getTime()) / 60000,
          pricingMode: product.pricingMode,
          pricingKind: product.pricingKind,
          discountPercent:
            line.originalSubtotal > 0 && line.savings > 0
              ? (line.savings / line.originalSubtotal) * 100
              : null,
          discountAmount: line.savings,
          tierApplied: null,
          // A line that recorded its promotion keeps it recorded (slice 9): the
          // one its extended price applied, which the check above has shown is
          // the stored one still in force, or null for none.
          ...(recordsPromotion ? { promotion: line.promotion ?? null } : {}),
          taxRate: tax.taxRate,
          taxAmount: tax.taxAmount,
          subtotalExclTax: tax.totalExclTax,
          subtotalInclTax:
            tax.totalExclTax !== null && tax.taxAmount !== null
              ? tax.totalExclTax + tax.taxAmount
              : line.subtotal,
        },
        unitPrice: line.unitPrice.toFixed(2),
        totalPrice: line.subtotal.toFixed(2),
        taxRate: money(tax.taxRate),
        taxAmount: money(tax.taxAmount),
        priceExclTax: money(tax.priceExclTax),
        totalExclTax: money(tax.totalExclTax),
        // A product line: the engine applied its rate.
        taxExempt: false,
      };
    }),
  };
  return {
    preview: {
      mode: "automatic",
      supplement,
      total: next.total,
      // The supplement is charged in the reservation's currency, whatever the store's is now.
      currency: reservationCurrency(reservation.currency, settings ?? null),
      endDate: end.toISOString(),
    },
    plan,
  };
};
