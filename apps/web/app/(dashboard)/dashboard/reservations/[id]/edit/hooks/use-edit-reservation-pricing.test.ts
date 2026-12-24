import assert from "node:assert/strict";
import { test } from "node:test";

import { toPricingCatalogProduct } from "@louez/api/services/catalogue-line-pricing";
import type { EditedLineTax } from "@louez/api/services/edit-line-pricing";
import type { PricingBreakdown, PricingKind, PricingMode } from "@louez/types";
import { getRentalPaid } from "@louez/utils";

import type { EditableItem } from "../types";
import {
  calculateEditableItemPrice,
  calculateUnitPriceFromTotal,
  editableItemWindowChanged,
  editSummaryFigures,
  previewEditTotals,
  storedPreviewLines,
} from "./use-edit-reservation-pricing";

/** A product as the server's catalogue holds it (`loadPricingCatalog`). */
const catalogueOf = (product: {
  price: string;
  pricingKind: PricingKind;
  pricingMode: PricingMode;
  basePeriodMinutes: number | null;
  rates?: Array<{ id: string; period: number; price: string }>;
}) =>
  toPricingCatalogProduct(
    {
      id: "product-1",
      name: "Included media set",
      description: null,
      images: [],
      price: product.price,
      deposit: "0.00",
      pricingKind: product.pricingKind,
      pricingMode: product.pricingMode,
      basePeriodMinutes: product.basePeriodMinutes,
      enforceStrictTiers: false,
      stockKind: "consumable",
      quantity: 10,
      trackUnits: false,
      bookingAttributeAxes: null,
      taxSettings: null,
      promotion: null,
    },
    (product.rates ?? []).map((rate) => ({
      ...rate,
      minDuration: 0,
      discountPercent: "0",
      displayOrder: 0,
    })),
    [],
  );

const fixedProductItem: EditableItem = {
  id: "item-1",
  productId: "product-1",
  quantity: 2,
  consumedQuantity: 0,
  unitPrice: 15,
  depositPerUnit: 0,
  isManualPrice: true,
  pricingMode: "day",
  pricingKind: "fixed",
  basePeriodMinutes: null,
  enforceStrictTiers: false,
  productSnapshot: {
    name: "Included media set",
    description: null,
    images: [],
  },
  product: {
    id: "product-1",
    name: "Included media set",
    price: "15.00",
    deposit: "0.00",
    images: [],
    tulipInsurable: false,
    quantity: 10,
    stockKind: "consumable",
    deliveryMode: "inherit",
    pricingKind: "fixed",
    pricingMode: "day",
    basePeriodMinutes: null,
    enforceStrictTiers: false,
    pricingTiers: [],
    seasonalPricings: [],
    catalogue: catalogueOf({
      price: "15.00",
      pricingKind: "fixed",
      pricingMode: "day",
      basePeriodMinutes: null,
    }),
  },
  stored: null,
};

test("manual fixed-price overrides stay independent of reservation dates", () => {
  const result = calculateEditableItemPrice(
    fixedProductItem,
    new Date("2026-08-01T10:00:00.000Z"),
    new Date("2026-08-04T10:00:00.000Z"),
  );

  assert.equal(result.duration, 1);
  assert.equal(result.totalPrice, 30);
  assert.equal(result.effectiveUnitPrice, 15);
});

test("a fixed total-price override divides by quantity but not duration", () => {
  assert.equal(
    calculateUnitPriceFromTotal({
      totalPrice: 40,
      quantity: 2,
      duration: 3,
      pricingKind: "fixed",
    }),
    20,
  );
});

const hourlyRateItem: EditableItem = {
  ...fixedProductItem,
  quantity: 1,
  unitPrice: 2.5,
  isManualPrice: false,
  pricingMode: "hour",
  basePeriodMinutes: 60,
  product: {
    ...fixedProductItem.product!,
    price: "2.50",
    pricingKind: "duration",
    pricingMode: "hour",
    basePeriodMinutes: 60,
    pricingTiers: [{ id: "day-rate", minDuration: 0, discountPercent: 0, period: 1440, price: 18 }],
    catalogue: catalogueOf({
      price: "2.50",
      pricingKind: "duration",
      pricingMode: "hour",
      basePeriodMinutes: 60,
      rates: [{ id: "day-rate", period: 1440, price: "18.00" }],
    }),
  },
};

test("a day rate on an hourly product is labelled in days, not hours", () => {
  const result = calculateEditableItemPrice(
    hourlyRateItem,
    new Date("2026-09-30T15:30:00.000Z"),
    new Date("2026-10-01T15:30:00.000Z"),
    "UTC",
  );

  assert.equal(result.totalPrice, 18);
  assert.equal(result.displayPricingMode, "day");
  assert.equal(result.displayDuration, 1);
  assert.equal(result.effectiveUnitPrice, 18);
});

test("an ordinary rate is not reported as savings", () => {
  const result = calculateEditableItemPrice(
    hourlyRateItem,
    new Date("2026-09-30T15:30:00.000Z"),
    new Date("2026-10-01T15:30:00.000Z"),
    "UTC",
  );

  assert.equal(result.savings, 0);
});

// The preview shows the total the edit writes (slice 10): the same engine, the
// same inputs. A line of 150.00 at 20 %, the server's numbers
// (actions.db.test.ts, edit-totals.db.test.ts).
const previewLine = { totalPrice: 150, effectiveUnitPrice: 75, product: null };
const previewOf = (
  storeTax: Parameters<typeof previewEditTotals>[0]["storeTax"],
  recorded: "inclusive" | "exclusive" | null = null,
) =>
  previewEditTotals({
    items: [previewLine],
    insuranceAmount: 0,
    discountAmount: 0,
    deliveryFee: 0,
    deposit: 0,
    storeTax,
    recordedTaxDisplayMode: recorded,
    recordedTaxRate: null,
    isPromoCodeDiscount: false,
  }).total;

test("the preview total: prices before tax, the tax on top", () => {
  assert.equal(previewOf({ enabled: true, defaultRate: 20, displayMode: "exclusive" }), 180);
});

test("the preview total: prices with tax, unchanged", () => {
  assert.equal(previewOf({ enabled: true, defaultRate: 20, displayMode: "inclusive" }), 150);
});

test("the preview total: taxes off, unchanged", () => {
  assert.equal(previewOf(undefined), 150);
});

test("the preview total: the mode the reservation recorded, not the store's today", () => {
  assert.equal(
    previewOf({ enabled: true, defaultRate: 20, displayMode: "exclusive" }, "inclusive"),
    150,
  );
});

test("the preview total: insurance outside the tax, the discount and the delivery in", () => {
  const { total } = previewEditTotals({
    items: [previewLine],
    insuranceAmount: 12.5,
    discountAmount: 10,
    deliveryFee: 20,
    deposit: 0,
    storeTax: { enabled: true, defaultRate: 20, displayMode: "exclusive" },
    recordedTaxDisplayMode: null,
    recordedTaxRate: null,
    isPromoCodeDiscount: false,
  });
  // (150 - 10 + 20) before tax, 20 % on top, and 12.50 of insurance with none.
  assert.equal(total, 204.5);
});

// The line prices of the edit (slice 11), as the form previews them.
const dayItem: EditableItem = {
  ...fixedProductItem,
  quantity: 1,
  unitPrice: 15,
  isManualPrice: false,
  product: { ...fixedProductItem.product!, price: "15.00", pricingKind: "duration" },
};
const TWO_DAYS = [
  new Date("2031-06-10T09:00:00.000Z"),
  new Date("2031-06-12T09:00:00.000Z"),
] as const;
const THREE_DAYS = [
  new Date("2031-06-10T09:00:00.000Z"),
  new Date("2031-06-13T09:00:00.000Z"),
] as const;

const stored = (totalPrice: number, pricingBreakdown: PricingBreakdown | null = null) => ({
  quantity: 1,
  unitPrice: totalPrice,
  totalPrice,
  taxRate: 20,
  pricingBreakdown,
});
const dayBreakdown = (
  duration: number,
  price: number,
  extra: Partial<PricingBreakdown> = {},
): PricingBreakdown => ({
  basePrice: price,
  effectivePrice: price,
  duration,
  pricingMode: "day",
  pricingKind: "duration",
  discountPercent: null,
  discountAmount: 0,
  tierApplied: null,
  taxRate: null,
  taxAmount: null,
  subtotalExclTax: null,
  subtotalInclTax: null,
  ...extra,
});

test("the preview of a line the edit leaves as it was: its stored price and rate", () => {
  // Booked at 10.00 a day, 20.00; the product costs 15.00 now.
  const result = calculateEditableItemPrice({ ...dayItem, stored: stored(20) }, ...TWO_DAYS);
  assert.equal(result.totalPrice, 20);
  assert.deepEqual(result.tax, { kind: "recorded", rate: 20 });
  // The same line once the window moved: priced again from the catalogue.
  assert.equal(
    calculateEditableItemPrice({ ...dayItem, stored: stored(20) }, ...THREE_DAYS, undefined, true)
      .totalPrice,
    45,
  );
});

test("the pickup day turned on or off alone moves only a line billed by calendar days", () => {
  // Booked at 2.00 an hour for 48 hours; the product costs 15.00 now.
  const hourItem: EditableItem = {
    ...dayItem,
    pricingMode: "hour",
    product: { ...dayItem.product!, pricingMode: "hour" },
    stored: stored(96, dayBreakdown(48, 2, { pricingMode: "hour" })),
  };
  const dayLine: EditableItem = { ...dayItem, stored: stored(20, dayBreakdown(2, 10)) };
  const toggled = {
    datesChanged: false,
    pickupDayUnbilledChanged: true,
    start: TWO_DAYS[0],
    end: TWO_DAYS[1],
    timezone: "UTC",
  };
  assert.equal(editableItemWindowChanged(hourItem, toggled), false);
  assert.equal(editableItemWindowChanged(dayLine, toggled), true);
  // Its product gone: as its breakdown recorded it.
  assert.equal(editableItemWindowChanged({ ...hourItem, product: null }, toggled), false);
  assert.equal(editableItemWindowChanged({ ...dayLine, product: null }, toggled), true);
  // Returned on its pickup day, no line bills calendar days; new dates move every line.
  const sameDay = { ...toggled, end: new Date("2031-06-10T18:00:00.000Z") };
  assert.equal(editableItemWindowChanged(dayLine, sameDay), false);
  assert.equal(editableItemWindowChanged(hourItem, { ...toggled, datesChanged: true }), true);

  // The hourly line's preview: its stored price, not today's 15.00 an hour.
  const preview = calculateEditableItemPrice(
    hourItem,
    ...TWO_DAYS,
    "UTC",
    editableItemWindowChanged(hourItem, toggled),
    "EUR",
    undefined,
    true,
  );
  assert.equal(preview.totalPrice, 96);
});

test("the preview of a promoted line whose window moved: the promotion recorded applied", () => {
  const tenADay = {
    ...dayItem,
    product: { ...dayItem.product!, price: "10.00" },
    stored: stored(
      16,
      dayBreakdown(2, 10, {
        promotion: { percentage: 20, originalSubtotal: 20, discountAmount: 4 },
      }),
    ),
  };
  const repriced = calculateEditableItemPrice(tenADay, ...THREE_DAYS, undefined, true);
  assert.equal(repriced.totalPrice, 24);
  assert.deepEqual(repriced.promotion, {
    percentage: 20,
    originalSubtotal: 30,
    discountAmount: 6,
  });
  // Kept as stored, it is as promoted as it was booked.
  const kept = calculateEditableItemPrice(tenADay, ...TWO_DAYS);
  assert.deepEqual([kept.totalPrice, kept.promotion?.discountAmount], [16, 4]);
});

test("the preview total: a promoted line takes no share of a promo code's discount, its own of the store's", () => {
  const promotion = { percentage: 20, originalSubtotal: 100, discountAmount: 20 };
  const totalOf = (isPromoCodeDiscount: boolean) =>
    previewEditTotals({
      items: [
        { ...previewLine, totalPrice: 80, tax: { kind: "recorded", rate: 20 }, promotion },
        { ...previewLine, totalPrice: 50, tax: { kind: "recorded", rate: 5.5 } },
      ],
      insuranceAmount: 0,
      discountAmount: 10,
      deliveryFee: 10,
      deposit: 0,
      storeTax: { enabled: true, defaultRate: 20, displayMode: "exclusive" },
      recordedTaxDisplayMode: "exclusive",
      recordedTaxRate: 20,
      isPromoCodeDiscount,
    }).total;
  // 80 + 16, 40 + 2.20, 10 + 2.
  assert.equal(totalOf(true), 150.2);
  // Its 10.00 spread over the 140.00 of both lines and the delivery: 5.71, 3.57 and 0.72.
  assert.equal(totalOf(false), 149.27);
});

test("the preview total: a store that charges no tax any more keeps the tax booked", () => {
  const totalOf = (tax: EditedLineTax, deliveryFee: number) =>
    previewEditTotals({
      items: [{ ...previewLine, totalPrice: 100, tax }],
      insuranceAmount: 0,
      discountAmount: 0,
      deliveryFee,
      deposit: 0,
      storeTax: { enabled: false, defaultRate: 10, displayMode: "inclusive" },
      recordedTaxDisplayMode: "exclusive",
      recordedTaxRate: 20,
      isPromoCodeDiscount: false,
    }).total;
  assert.equal(totalOf({ kind: "recorded", rate: 20 }, 0), 120);
  assert.equal(totalOf({ kind: "recorded", rate: 20 }, 5), 126);
  // Priced again, or booked with none: nothing is taxed.
  assert.equal(totalOf({ kind: "today" }, 5), 105);
  assert.equal(totalOf({ kind: "not_recorded" }, 5), 105);
});

test("the preview of the delivery fee alone: every line as stored, a typed price at the rate it recorded", () => {
  const typed = {
    id: "line",
    productId: null,
    quantity: 1,
    consumedQuantity: 0,
    unitPrice: "100.00",
    depositPerUnit: "0.00",
    totalPrice: "100.00",
    taxRate: "20.00",
    isCustomItem: true,
    pricingBreakdown: null,
    productSnapshot: { name: "Repair", description: null, images: [] },
    product: null,
  };
  const { total } = previewEditTotals({
    items: storedPreviewLines([typed]),
    insuranceAmount: 0,
    discountAmount: 0,
    deliveryFee: 10,
    deposit: 0,
    // The store's rate is 10 % since.
    storeTax: { enabled: true, defaultRate: 10, displayMode: "exclusive" },
    recordedTaxDisplayMode: "exclusive",
    recordedTaxRate: null,
    isPromoCodeDiscount: false,
  });
  // 100 + 20, 10 + 1.
  assert.equal(total, 131);
});

test("the preview of an added line: its days in the booking's zone, its promotion in the store's", () => {
  // Priced in New York, the store in Los Angeles since, where 20 November is not over.
  const pricedAt = new Date("2030-11-21T05:30:00.000Z");
  const added = (promotion: { startsOn: string | null; endsOn: string | null }): EditableItem => ({
    ...dayItem,
    id: "new-1",
    stored: null,
    product: {
      ...dayItem.product!,
      price: "10.00",
      catalogue: {
        ...dayItem.product!.catalogue,
        pricingKind: "duration",
        price: 10,
        promotion: { percentage: 20, ...promotion },
        promotionTimezone: "America/Los_Angeles",
      },
    },
  });
  const preview = (item: EditableItem) => {
    const { totalPrice, savings, discountPercent } = calculateEditableItemPrice(
      item,
      // Friday 17:00 to Monday 01:00 in New York, Sunday 22:00 in Los Angeles.
      new Date("2031-06-13T21:00:00.000Z"),
      new Date("2031-06-16T05:00:00.000Z"),
      "America/New_York",
      false,
      "EUR",
      pricedAt,
      true,
    );
    return { totalPrice, savings, discountPercent };
  };
  assert.deepEqual(preview(added({ startsOn: null, endsOn: "2030-11-20" })), {
    totalPrice: 24,
    savings: 6,
    discountPercent: 20,
  });
  assert.deepEqual(preview(added({ startsOn: "2030-11-21", endsOn: null })), {
    totalPrice: 30,
    savings: 0,
    discountPercent: null,
  });
});

test("the preview of a line whose product is gone: what it stored, or its stored total when the server refuses", () => {
  // 90.00 for three days, as the dashboard stored it; the product deleted since.
  const minutes = dayBreakdown(4320, 30, { durationMinutes: 4320 });
  const gone = { ...dayItem, unitPrice: 90, product: null, stored: stored(90, minutes) };
  assert.equal(calculateEditableItemPrice(gone, ...THREE_DAYS).totalPrice, 90);
  // Three units at 90.00 for two: in proportion, rounded once.
  assert.equal(calculateEditableItemPrice({ ...gone, quantity: 3 }, ...THREE_DAYS).totalPrice, 270);
  // Its window moved: the server refuses; the stored total stays on screen.
  const fourDays = new Date("2031-06-14T09:00:00.000Z");
  assert.equal(
    calculateEditableItemPrice(gone, THREE_DAYS[0], fourDays, undefined, true).totalPrice,
    90,
  );
});

test("the preview total: a line kept at its stored price keeps the rate it recorded", () => {
  // The store's rate is 10 % now; the kept line recorded 20 %.
  const { total } = previewEditTotals({
    items: [
      {
        totalPrice: 20,
        effectiveUnitPrice: 10,
        product: dayItem.product,
        tax: { kind: "recorded", rate: 20 },
      },
      { totalPrice: 40, effectiveUnitPrice: 10, product: dayItem.product, tax: { kind: "today" } },
    ],
    insuranceAmount: 0,
    discountAmount: 0,
    deliveryFee: 0,
    deposit: 0,
    storeTax: { enabled: true, defaultRate: 10, displayMode: "exclusive" },
    recordedTaxDisplayMode: "exclusive",
    recordedTaxRate: null,
    isPromoCodeDiscount: false,
  });
  assert.equal(total, 68);
});

// The summary shows what is stored and what will be written, each a total tax
// included; the subtotal and the tax as lines of their own when prices are
// given before tax, as the creation form shows them.
const summaryOf = (
  storeTax: Parameters<typeof previewEditTotals>[0]["storeTax"],
  storedTotal: number,
  currency = "EUR",
  items = [previewLine],
) =>
  editSummaryFigures({
    storedTotal,
    preview: previewEditTotals({
      items,
      insuranceAmount: 0,
      discountAmount: 0,
      deliveryFee: 0,
      deposit: 0,
      storeTax,
      recordedTaxDisplayMode: null,
      recordedTaxRate: null,
      isPromoCodeDiscount: false,
      currency,
    }),
    discountAmount: 0,
    rentalPaid: 0,
    currency,
  });

test("the summary, prices before tax: after is the total tax included, with its subtotal and tax", () => {
  // Stored at 120.00 for 100.00 before tax; the line now 150.00 before tax.
  const figures = summaryOf({ enabled: true, defaultRate: 20, displayMode: "exclusive" }, 120);
  assert.equal(figures.before, 120);
  assert.equal(figures.after, 180);
  assert.equal(figures.difference, 60);
  assert.deepEqual(figures.taxLines, { subtotal: 150, tax: 30 });
  // The subtotal row says it is before tax (« Sous-total HT »), as in production.
  assert.equal(figures.subtotalExclTax, true);
});

test("the summary, prices with tax: no tax line, the totals as written", () => {
  const figures = summaryOf({ enabled: true, defaultRate: 20, displayMode: "inclusive" }, 120);
  assert.equal(figures.after, 150);
  assert.equal(figures.difference, 30);
  assert.equal(figures.taxLines, null);
  assert.equal(figures.subtotalExclTax, false);
});

test("the summary, taxes off: no tax line", () => {
  const figures = summaryOf(undefined, 120);
  assert.equal(figures.after, 150);
  assert.equal(figures.taxLines, null);
});

test("the summary in yen: whole yen, the tax on top", () => {
  // ¥315 before tax at 20 %: ¥63 of tax, ¥378; stored at ¥360.
  const figures = summaryOf(
    { enabled: true, defaultRate: 20, displayMode: "exclusive" },
    360,
    "JPY",
    [{ totalPrice: 315, effectiveUnitPrice: 315, product: null }],
  );
  assert.equal(figures.after, 378);
  assert.equal(figures.difference, 18);
  assert.deepEqual(figures.taxLines, { subtotal: 315, tax: 63 });
});

test("the summary keeps the stored discount as a line of its own", () => {
  const figures = editSummaryFigures({
    storedTotal: 100,
    preview: { subtotal: 150, taxAmount: null, total: 140, taxOnTop: false },
    discountAmount: 10,
    rentalPaid: 0,
    currency: "EUR",
  });
  assert.equal(figures.discount, 10);
  assert.equal(figures.difference, 40);
});

// What the hint under the difference says: what was paid beyond the new total is to
// give back; what the new total still asks of the customer is left to pay. "Paid" is
// the one rule of the payment section (`getRentalPaid`): completed rental payments in
// the reservation's currency, less the refunds made, the deposit apart.
const editedTo = (after: number, rentalPaid: number, storedTotal = 72, currency = "EUR") =>
  editSummaryFigures({
    storedTotal,
    preview: { subtotal: after, taxAmount: null, total: after, taxOnTop: false },
    discountAmount: 0,
    rentalPaid,
    currency,
  });

test("the balance: lowered below the total but above what was paid, the customer still owes, nothing is given back", () => {
  // 72.00, 42.00 paid, edited down to 56.00: 14.00 left to pay.
  const figures = editedTo(56, 42);
  assert.equal(figures.difference, -16);
  assert.deepEqual(figures.balance, { kind: "due", amount: 14 });
});

test("the balance: lowered below what was paid, only the excess is given back", () => {
  assert.deepEqual(editedTo(56, 72).balance, { kind: "refund", amount: 16 });
  assert.deepEqual(editedTo(56, 60).balance, { kind: "refund", amount: 4 });
});

test("the balance: lowered to exactly what was paid, nothing to give back nor to pay", () => {
  assert.equal(editedTo(42, 42).balance, null);
});

test("the balance: raised, what is left to pay, not the difference", () => {
  // Nothing paid yet: the whole new total is owed, not only the 8.00 added.
  assert.deepEqual(editedTo(80, 0).balance, { kind: "due", amount: 80 });
  assert.deepEqual(editedTo(80, 72).balance, { kind: "due", amount: 8 });
});

test("the balance reads what was paid by the payment section's rule: refunds off, deposit apart", () => {
  const rentalPaid = getRentalPaid(
    [
      { id: "p1", type: "rental", status: "completed", amount: "72.00", method: "cash" },
      // Given back by hand: 72.00 paid, 20.00 refunded.
      {
        id: "r1",
        type: "rental",
        status: "completed",
        amount: "20.00",
        method: "cash",
        refundOfPaymentId: "p1",
      },
      { id: "d1", type: "deposit", status: "completed", amount: "300.00", method: "cash" },
      {
        id: "p2",
        type: "rental",
        status: "pending",
        amount: "30.00",
        method: "stripe",
        stripePaymentIntentId: null,
        stripeCheckoutSessionId: "cs_1",
      },
    ],
    "EUR",
  );
  assert.equal(rentalPaid, 52);
  assert.deepEqual(editedTo(56, rentalPaid).balance, { kind: "due", amount: 4 });
  assert.deepEqual(editedTo(40, rentalPaid).balance, { kind: "refund", amount: 12 });
});

test("the balance in yen: whole yen", () => {
  assert.deepEqual(editedTo(5600, 7200, 7200, "JPY").balance, { kind: "refund", amount: 1600 });
});

// The tier a line reached is given as figures, not words: the card says it in
// the dashboard's language ("-20% (7+ days)", "-20 % (7+ jours)").
const tieredDayItem: EditableItem = {
  ...dayItem,
  pricingKind: "duration",
  product: {
    ...dayItem.product!,
    pricingTiers: [{ id: "week", minDuration: 7, discountPercent: 20 }],
  },
};
const EIGHT_DAYS = [
  new Date("2031-06-10T09:00:00.000Z"),
  new Date("2031-06-18T09:00:00.000Z"),
] as const;

test("the tier a line reached: its percentage, its threshold and the threshold's period", () => {
  const result = calculateEditableItemPrice(tieredDayItem, ...EIGHT_DAYS, "UTC");
  assert.deepEqual(result.tierDiscount, {
    percent: 20,
    threshold: { minDuration: 7, pricingMode: "day" },
  });
  // 8 days at 15.00, 20 % off: the price itself is unchanged by the label.
  assert.equal(result.totalPrice, 96);
});

test("a line below every tier, or priced by hand, says no tier", () => {
  assert.equal(calculateEditableItemPrice(tieredDayItem, ...THREE_DAYS, "UTC").tierDiscount, null);
  assert.equal(
    calculateEditableItemPrice({ ...tieredDayItem, isManualPrice: true }, ...EIGHT_DAYS, "UTC")
      .tierDiscount,
    null,
  );
});

// A season with tiers of its own: 50.00 a day, 10 % from 3 days. Eight days
// in the season pay 360.00 (10 % off 400.00): the badge says the 10 % paid,
// never a standard tier's threshold, whatever its percentage.
const seasonal = (
  standardTier: { minDuration: number; discountPercent: number },
  season = { startDate: "2031-06-01", endDate: "2031-06-30" },
): EditableItem => ({
  ...tieredDayItem,
  product: {
    ...tieredDayItem.product!,
    price: "50.00",
    pricingTiers: [{ id: "standard", ...standardTier }],
    seasonalPricings: [
      {
        id: "summer",
        name: "Summer",
        ...season,
        basePrice: 50,
        tiers: [{ id: "summer-3", minDuration: 3, discountPercent: 10, displayOrder: 0 }],
        rates: [],
      },
    ],
  },
});

test("a season's tier applied: its percentage alone, not the standard tier's", () => {
  const result = calculateEditableItemPrice(
    seasonal({ minDuration: 7, discountPercent: 20 }),
    ...EIGHT_DAYS,
    "UTC",
  );
  assert.equal(result.totalPrice, 360);
  assert.deepEqual(result.tierDiscount, { percent: 10, threshold: null });
});

test("a season's tier with the standard tier's percentage: still no standard threshold", () => {
  // 10 % from 3 days in the season, 10 % from 7 days in the standard grid.
  const result = calculateEditableItemPrice(
    seasonal({ minDuration: 7, discountPercent: 10 }),
    ...EIGHT_DAYS,
    "UTC",
  );
  assert.equal(result.totalPrice, 360);
  assert.deepEqual(result.tierDiscount, { percent: 10, threshold: null });
});

test("a season that does not cover the booking: the standard tier and its threshold", () => {
  const result = calculateEditableItemPrice(
    seasonal(
      { minDuration: 7, discountPercent: 20 },
      { startDate: "2031-08-01", endDate: "2031-08-31" },
    ),
    ...EIGHT_DAYS,
    "UTC",
  );
  // 8 days at 50.00, 20 % off.
  assert.equal(result.totalPrice, 320);
  assert.deepEqual(result.tierDiscount, {
    percent: 20,
    threshold: { minDuration: 7, pricingMode: "day" },
  });
});
