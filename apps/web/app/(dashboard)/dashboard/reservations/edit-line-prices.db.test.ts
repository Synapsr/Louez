import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { asc, eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type {
  AppliedProductPromotion,
  PricingBreakdown,
  StoreSettings,
  TaxSettings,
} from "@louez/types";

import { toPricingCatalogProduct } from "@louez/api/services/catalogue-line-pricing";
import { storedProductLineOf } from "@louez/api/services/edit-line-pricing";
import { linePricingKind, pricingBasisOf } from "@louez/api/services/pricing-facts";
import { storePromotionTimezone } from "@louez/utils";

import type { EditableItem } from "./[id]/edit/types";
import {
  calculateEditableItemPrice,
  editableItemWindowChanged,
  previewEditTotals,
} from "./[id]/edit/hooks/use-edit-reservation-pricing";
import { STORE_KEY } from "./actions-test-stubs";

// The line prices of a reservation the store edits from the dashboard
// (docs/domain/reservation-changes.md, slice 11): which lines are priced
// again, and from what.

const STORE = "store_line_prices";
const CUSTOMER = "customer_line_prices";
const DAY = 86_400_000;
const START = new Date("2031-06-10T09:00:00.000Z");
const TWO_DAYS = new Date(START.getTime() + 2 * DAY);
const THREE_DAYS = new Date(START.getTime() + 3 * DAY);
const FOUR_DAYS = new Date(START.getTime() + 4 * DAY);

const HT: TaxSettings = { enabled: true, defaultRate: 20, displayMode: "exclusive" };

// The insurer is not connected: no edit here asks for insurance.
const INSURER_STUBS: Record<string, string> = {
  "@/lib/integrations/tulip/state": `export async function resolveTulipIntegrationForStore() {
    return { settings: { enabled: false, connectedAt: null, publicMode: "no_public", renterUid: null } };
  }\n`,
  "@/lib/integrations/tulip/contracts": `export async function previewTulipQuoteForCheckout() { throw new Error("no insurer in tests"); }
  export async function getTulipCoverageSummary() { return { insuredProductCount: 0, uninsuredProductCount: 0, insuredProductIds: [] }; }
  export async function createTulipContractForReservation() {}
  export async function syncTulipContractForReservation() {}\n`,
};
const INSURER_SCHEME = "louez-edit-line-prices-insurer:";
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    const parent = context.parentURL ? decodeURIComponent(context.parentURL) : "";
    if (parent.endsWith("/dashboard/reservations/actions.ts") && specifier in INSURER_STUBS) {
      return { shortCircuit: true, url: `${INSURER_SCHEME}${specifier}` };
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.startsWith(INSURER_SCHEME)) return next(url, context);
    return {
      shortCircuit: true,
      format: "module",
      source: INSURER_STUBS[url.slice(INSURER_SCHEME.length)],
    };
  },
});

/** A breakdown as the checkout or an earlier edit wrote it for a day-priced line. */
const breakdownOf = (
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

interface Line {
  productId: string;
  quantity: number;
  totalPrice: string;
  breakdown?: PricingBreakdown | null;
  taxRate?: string | null;
}

describe(
  "the line prices of an edit (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let actions: typeof import("./actions");
    let priceCart: typeof import("@louez/api/services/price-cart");
    let reservationDates: typeof import("@louez/api/services/reservation-dates");
    let editContext: typeof import("@louez/api/services");
    let editableItems: typeof import("./[id]/edit/utils/editable-items");
    let counter = 0;
    const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(6, "0")}`;

    /** The store's settings, on its row and in the session the action reads. */
    async function useStore(settings: Partial<StoreSettings>) {
      const merged = {
        reservationMode: "request" as const,
        advanceNoticeMinutes: 0,
        currency: "EUR",
        ...settings,
      } as StoreSettings;
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: merged })
        .where(eq(louezDb.stores.id, STORE));
      Reflect.set(globalThis, STORE_KEY, {
        id: STORE,
        userId: "",
        name: "Edit line prices",
        slug: "edit-line-prices",
        address: null,
        latitude: null,
        longitude: null,
        settings: merged,
        stripeAccountId: null,
      });
    }

    before(async () => {
      database = await createTestDatabase("edit_line_prices");
      louezDb = await import("@louez/db");
      actions = await import("./actions");
      await import("@louez/mcp/testing/cjs-named-exports");
      priceCart = await import("@louez/api/services/price-cart");
      reservationDates = await import("@louez/api/services/reservation-dates");
      editContext = await import("@louez/api/services");
      editableItems = await import("./[id]/edit/utils/editable-items");
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner_line_prices",
        name: "Edit line prices",
        slug: "edit-line-prices",
      });
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "renter@example.test",
        firstName: "Renter",
        lastName: "Test",
      });
    });

    after(async () => {
      Reflect.deleteProperty(globalThis, STORE_KEY);
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /** A product priced by the day, or by `pricingMode`, at a rate of `basePeriodMinutes` if given. */
    async function product(
      price = "10.00",
      pricingMode: "hour" | "day" | "week" = "day",
      basePeriodMinutes: number | null = null,
    ) {
      const id = nextId("prd");
      await louezDb.db.insert(louezDb.products).values({
        id,
        storeId: STORE,
        name: `Kayak ${id}`,
        price,
        pricingMode,
        basePeriodMinutes,
        quantity: 20,
      });
      return id;
    }

    /** A confirmed reservation from `start` (START) to `end`, with these lines as stored. */
    async function booking(
      lines: Line[],
      options: {
        start?: Date;
        end?: Date;
        taxDisplayMode?: "inclusive" | "exclusive" | null;
        pickupDayUnbilled?: boolean;
        pricingTimezone?: string;
        salesChannel?: "marketplace";
      } = {},
    ) {
      const id = nextId("res");
      const total = lines.reduce((sum, line) => sum + Number(line.totalPrice), 0).toFixed(2);
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "confirmed",
        startDate: options.start ?? START,
        endDate: options.end ?? TWO_DAYS,
        subtotalAmount: total,
        depositAmount: "0.00",
        totalAmount: total,
        currency: "EUR",
        taxDisplayMode: options.taxDisplayMode ?? null,
        pickupDayUnbilled: options.pickupDayUnbilled ?? false,
        pricingTimezone: options.pricingTimezone ?? null,
        source: "online",
        salesChannel: options.salesChannel ?? null,
      });
      const itemIds: string[] = [];
      for (const line of lines) {
        const itemId = nextId("itm");
        itemIds.push(itemId);
        await louezDb.db.insert(louezDb.reservationItems).values({
          id: itemId,
          reservationId: id,
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: (Number(line.totalPrice) / line.quantity).toFixed(2),
          depositPerUnit: "0.00",
          totalPrice: line.totalPrice,
          taxRate: line.taxRate ?? null,
          productSnapshot: { name: `Line ${itemId}`, description: null, images: [] },
          pricingBreakdown: line.breakdown ?? null,
        });
      }
      return { id, itemIds };
    }

    /** The lines as the form sends them: every line, the given quantities. */
    /** The periods of a mode in the stored window: any started period in full, as the form counts it. */
    const periodsOf = (row: { startDate: Date; endDate: Date }, mode: "hour" | "day" | "week") =>
      Math.max(
        1,
        Math.ceil(
          (row.endDate.getTime() - row.startDate.getTime()) /
            60_000 /
            { hour: 60, day: 1440, week: 10_080 }[mode],
        ),
      );

    /**
     * The lines as the form sends them: every line, the given quantities; a
     * price typed by hand as its price per period over the stored window.
     */
    const formLines = async (reservationId: string, quantities: Record<string, number> = {}) => {
      const row = await reservationRow(reservationId);
      return (await items(reservationId)).map((item) => {
        const basis = pricingBasisOf(item.pricingBreakdown);
        const typed = basis?.isManualOverride === true;
        const pricingMode = typed ? basis.pricingMode : ("day" as const);
        const periods = periodsOf(row, pricingMode);
        return {
          id: item.id,
          productId: item.productId,
          quantity: quantities[item.id] ?? item.quantity,
          unitPrice: typed
            ? Number(item.totalPrice) / (periods * item.quantity)
            : Number(item.unitPrice),
          depositPerUnit: 0,
          isManualPrice: typed,
          pricingMode,
          productSnapshot: { name: item.productSnapshot.name },
        };
      });
    };

    const items = (reservationId: string) =>
      louezDb.db
        .select()
        .from(louezDb.reservationItems)
        .where(eq(louezDb.reservationItems.reservationId, reservationId))
        .orderBy(asc(louezDb.reservationItems.id));

    const reservationRow = async (reservationId: string) => {
      const [row] = await louezDb.db
        .select()
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, reservationId));
      assert.ok(row);
      return row;
    };

    const deleteProduct = (productId: string) =>
      louezDb.db.delete(louezDb.products).where(eq(louezDb.products.id, productId));

    /**
     * The total the edit form shows for an edit, from the reservation as
     * stored, its lines built as the form builds them (`toEditableItem`).
     */
    async function previewOf(
      reservationId: string,
      edit: {
        end?: Date;
        quantities?: Record<string, number>;
        /** Lines the store adds in the form, priced at `pricedAt`, the server's instant. */
        added?: Array<{ productId: string; quantity: number }>;
        pricedAt?: Date;
        /** Prices the store types in a line's price field, by line id. */
        typed?: Record<string, number>;
        /** The pickup day billed or not, as the form's switch leaves it; absent: as stored. */
        pickupDayUnbilled?: boolean;
      },
    ) {
      const row = await reservationRow(reservationId);
      const end = edit.end ?? row.endDate;
      const [store] = await louezDb.db
        .select({ settings: louezDb.stores.settings })
        .from(louezDb.stores)
        .where(eq(louezDb.stores.id, STORE));
      const editable: EditableItem[] = [];
      /** The product as the edit context gives it to the form. */
      const formProduct = (product: typeof louezDb.products.$inferSelect) => ({
        id: product.id,
        name: product.name,
        price: product.price,
        deposit: product.deposit ?? "0.00",
        quantity: product.quantity,
        stockKind: product.stockKind,
        deliveryMode: product.deliveryMode,
        pricingKind: product.pricingKind,
        pricingMode: product.pricingMode,
        basePeriodMinutes: product.basePeriodMinutes,
        enforceStrictTiers: product.enforceStrictTiers,
        taxSettings: product.taxSettings,
        pricingTiers: [],
        seasonalPricings: [],
        catalogue: {
          ...toPricingCatalogProduct(product, [], []),
          promotionTimezone: storePromotionTimezone(store?.settings?.timezone),
        },
      });
      const added: EditableItem[] = [];
      for (const line of edit.added ?? []) {
        const [product] = await louezDb.db
          .select()
          .from(louezDb.products)
          .where(eq(louezDb.products.id, line.productId));
        assert.ok(product);
        added.push({
          id: `new-${line.productId}`,
          productId: product.id,
          quantity: line.quantity,
          consumedQuantity: 0,
          unitPrice: Number(product.price),
          depositPerUnit: 0,
          isManualPrice: false,
          pricingMode: product.pricingMode,
          pricingKind: linePricingKind({ product }),
          productSnapshot: { name: product.name, description: null, images: [] },
          product: formProduct(product),
          stored: null,
        });
      }
      for (const item of await items(reservationId)) {
        const [product] = item.productId
          ? await louezDb.db
              .select()
              .from(louezDb.products)
              .where(eq(louezDb.products.id, item.productId))
          : [];
        const basis = pricingBasisOf(item.pricingBreakdown);
        const typed = basis?.isManualOverride === true;
        const typedNow = edit.typed?.[item.id];
        editable.push({
          id: item.id,
          productId: item.productId,
          quantity: edit.quantities?.[item.id] ?? item.quantity,
          consumedQuantity: 0,
          // A typed price read from its total over the stored window, as the form reads it.
          unitPrice:
            typedNow ??
            (typed
              ? Number(item.totalPrice) / (periodsOf(row, basis.pricingMode) * item.quantity)
              : Number(item.unitPrice)),
          depositPerUnit: 0,
          isManualPrice: typedNow !== undefined || basis?.isManualOverride === true,
          pricingMode: product?.pricingMode ?? basis?.pricingMode ?? "day",
          pricingKind: linePricingKind({ product, pricingBreakdown: item.pricingBreakdown }),
          productSnapshot: item.productSnapshot,
          product: product ? formProduct(product) : null,
          stored: item.productId ? storedProductLineOf(item) : null,
        });
      }
      // The form sends the lines it loaded, then the ones the store added.
      editable.push(...added);
      const settings = store?.settings;
      const pickupDayUnbilled = edit.pickupDayUnbilled ?? row.pickupDayUnbilled;
      const datesChanged = end.getTime() !== row.endDate.getTime();
      // As the form: new dates in the store's zone, the stored ones in the one of their price.
      const timezone = datesChanged
        ? settings?.timezone
        : (row.pricingTimezone ?? settings?.timezone);
      const calculated = editable.map((item) => ({
        ...item,
        ...calculateEditableItemPrice(
          item,
          row.startDate,
          end,
          timezone,
          editableItemWindowChanged(item, {
            datesChanged,
            pickupDayUnbilledChanged: pickupDayUnbilled !== row.pickupDayUnbilled,
            start: row.startDate,
            end,
            timezone,
          }),
          row.currency ?? "EUR",
          edit.pricedAt,
          pickupDayUnbilled,
          settings?.durationRounding,
        ),
      }));
      return previewEditTotals({
        items: calculated,
        insuranceAmount: 0,
        discountAmount: 0,
        deliveryFee: 0,
        deposit: 0,
        storeTax: store?.settings?.tax,
        recordedTaxDisplayMode: row.taxDisplayMode,
        recordedTaxRate: row.taxRate === null ? null : Number(row.taxRate),
        isPromoCodeDiscount: false,
        currency: row.currency ?? "EUR",
      }).total.toFixed(2);
    }

    describe("a line the edit does not change", () => {
      test("keeps its price when another line changes, whatever its product's price did since", async () => {
        await useStore({});
        const [kayak, canoe] = [await product(), await product()];
        // Two days at 10.00 each, as booked.
        const { id, itemIds } = await booking([
          { productId: kayak, quantity: 1, totalPrice: "20.00" },
          { productId: canoe, quantity: 1, totalPrice: "20.00" },
        ]);
        await louezDb.db
          .update(louezDb.products)
          .set({ price: "15.00" })
          .where(eq(louezDb.products.id, kayak));

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [itemIds[1]!]: 2 }),
        });

        assert.equal(result.error, undefined);
        const [kayakLine, canoeLine] = await items(id);
        // As booked, 2 × 10.00; the line changed is priced at today's 10.00 a day.
        assert.equal(kayakLine?.totalPrice, "20.00");
        assert.equal(kayakLine?.unitPrice, "20.00");
        assert.equal(canoeLine?.totalPrice, "40.00");
      });

      test("keeps its tax rate when another line changes, whatever the store's rate did since", async () => {
        await useStore({ tax: HT });
        const [kayak, canoe] = [await product(), await product()];
        const { id, itemIds } = await booking(
          [
            { productId: kayak, quantity: 1, totalPrice: "20.00", taxRate: "20.00" },
            { productId: canoe, quantity: 1, totalPrice: "20.00", taxRate: "20.00" },
          ],
          { taxDisplayMode: "exclusive" },
        );
        await useStore({ tax: { ...HT, defaultRate: 10 } });
        const shown = await previewOf(id, { quantities: { [itemIds[1]!]: 2 } });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [itemIds[1]!]: 2 }),
        });
        assert.equal(
          shown,
          (await reservationRow(id)).totalAmount,
          "the form showed what is written",
        );

        assert.equal(result.error, undefined);
        const [kayakLine, canoeLine] = await items(id);
        // The line kept keeps its rate and its tax; the line changed gets today's.
        assert.equal(kayakLine?.taxRate, "20.00");
        assert.equal(kayakLine?.taxAmount, "4.00");
        assert.equal(canoeLine?.taxRate, "10.00");
        // 20.00 + 4.00 of tax, and 40.00 + 4.00.
        assert.equal((await reservationRow(id)).totalAmount, "68.00");
      });

      test("that recorded no rate is taxed by today's settings, and the store is told", async () => {
        await useStore({ tax: HT });
        const [kayak, canoe] = [await product(), await product()];
        // Recorded before tax; the kayak line priced while taxes were off, no rate.
        const { id, itemIds } = await booking(
          [
            { productId: kayak, quantity: 1, totalPrice: "20.00", taxRate: null },
            { productId: canoe, quantity: 1, totalPrice: "20.00", taxRate: "20.00" },
          ],
          { taxDisplayMode: "exclusive" },
        );
        const shown = await previewOf(id, { quantities: { [itemIds[1]!]: 2 } });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [itemIds[1]!]: 2 }),
        });

        assert.equal(result.error, undefined);
        const [kayakLine] = await items(id);
        // 20.00 + 4.00 of tax for the line kept, 40.00 + 8.00 for the other.
        assert.equal(kayakLine?.taxRate, "20.00");
        assert.equal(kayakLine?.taxAmount, "4.00");
        assert.equal((await reservationRow(id)).totalAmount, "72.00");
        assert.equal(shown, "72.00");
        assert.deepEqual(
          result.warnings?.filter((warning) => warning.key === "errors.editTaxAdded"),
          [{ key: "errors.editTaxAdded", params: { previousTotal: "40.00", newTotal: "72.00" } }],
        );
      });

      test("that recorded no rate, prices with tax: the tax is inside, no warning", async () => {
        await useStore({ tax: { ...HT, displayMode: "inclusive" } });
        const [kayak, canoe] = [await product(), await product()];
        const { id, itemIds } = await booking(
          [
            { productId: kayak, quantity: 1, totalPrice: "20.00", taxRate: null },
            { productId: canoe, quantity: 1, totalPrice: "20.00", taxRate: "20.00" },
          ],
          { taxDisplayMode: "inclusive" },
        );

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [itemIds[1]!]: 2 }),
        });

        assert.equal(result.error, undefined);
        assert.equal((await reservationRow(id)).totalAmount, "60.00");
        assert.equal(
          (result.warnings ?? []).some((warning) => warning.key === "errors.editTaxAdded"),
          false,
        );
      });
    });

    describe("a line priced again that recorded its promotion", () => {
      test("its window moved: the promotion recorded is applied to the new price", async () => {
        await useStore({});
        const kayak = await product();
        // Two days at 10.00, 20 % off: 16.00.
        const { id } = await booking([
          {
            productId: kayak,
            quantity: 1,
            totalPrice: "16.00",
            breakdown: breakdownOf(2, 10, {
              promotion: { percentage: 20, originalSubtotal: 20, discountAmount: 4 },
            }),
          },
        ]);

        const shown = await previewOf(id, { end: THREE_DAYS });

        const result = await actions.updateReservation(id, {
          endDate: THREE_DAYS,
          items: await formLines(id),
        });

        assert.equal(result.error, undefined);
        assert.equal(
          shown,
          (await reservationRow(id)).totalAmount,
          "the form showed what is written",
        );
        const [line] = await items(id);
        // Three days at 10.00, the promotion of 20 % taken off as recorded, though
        // the product holds no promotion any more.
        assert.equal(line?.totalPrice, "24.00");
        assert.deepEqual(line?.pricingBreakdown?.promotion, {
          percentage: 20,
          originalSubtotal: 30,
          discountAmount: 6,
        });
        assert.equal((await reservationRow(id)).totalAmount, "24.00");
      });

      test("its quantity changed: the promotion recorded is applied to the new price", async () => {
        await useStore({});
        const kayak = await product();
        const { id, itemIds } = await booking([
          {
            productId: kayak,
            quantity: 1,
            totalPrice: "16.00",
            breakdown: breakdownOf(2, 10, {
              promotion: { percentage: 20, originalSubtotal: 20, discountAmount: 4 },
            }),
          },
        ]);

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [itemIds[0]!]: 2 }),
        });

        assert.equal(result.error, undefined);
        const [line] = await items(id);
        // Two for two days at 10.00, 40.00, less 20 %.
        assert.equal(line?.totalPrice, "32.00");
      });

      test("its window moved through a date change alone: the promotion recorded is applied", async () => {
        await useStore({});
        const kayak = await product();
        const { id } = await booking([
          {
            productId: kayak,
            quantity: 1,
            totalPrice: "16.00",
            breakdown: breakdownOf(2, 10, {
              promotion: { percentage: 20, originalSubtotal: 20, discountAmount: 4 },
            }),
          },
        ]);

        const result = await actions.updateReservation(id, { endDate: THREE_DAYS });

        assert.equal(result.error, undefined);
        const [line] = await items(id);
        assert.equal(line?.totalPrice, "24.00");
      });

      test("a dashboard creation during a promotion, then its window moved after the promotion ended: the promotion it recorded is kept", async () => {
        await useStore({});
        const kayak = await product();
        await louezDb.db
          .update(louezDb.products)
          .set({ promotion: { percentage: 20, startsOn: null, endsOn: null } })
          .where(eq(louezDb.products.id, kayak));
        const created = await actions.createManualReservation({
          customerId: CUSTOMER,
          startDate: START,
          endDate: TWO_DAYS,
          items: [{ productId: kayak, quantity: 1 }],
          sendConfirmationEmail: false,
        });
        assert.ok(created.reservationId, JSON.stringify(created));
        const id = created.reservationId;
        // Two days at 10.00, 20 % off.
        assert.equal((await items(id))[0]?.totalPrice, "16.00");
        // The promotion ends.
        await louezDb.db
          .update(louezDb.products)
          .set({ promotion: null })
          .where(eq(louezDb.products.id, kayak));

        const shown = await previewOf(id, { end: THREE_DAYS });
        const result = await actions.updateReservation(id, {
          endDate: THREE_DAYS,
          items: await formLines(id),
        });

        assert.equal(result.error, undefined);
        const [line] = await items(id);
        // Three days at 10.00, the 20 % it recorded taken off.
        assert.equal(line?.totalPrice, "24.00");
        assert.deepEqual(line?.pricingBreakdown?.promotion, {
          percentage: 20,
          originalSubtotal: 30,
          discountAmount: 6,
        });
        assert.equal(
          shown,
          (await reservationRow(id)).totalAmount,
          "the form showed what is written",
        );
      });

      test("a recorded 'none' stays recorded", async () => {
        await useStore({});
        const kayak = await product();
        const { id } = await booking([
          {
            productId: kayak,
            quantity: 1,
            totalPrice: "20.00",
            breakdown: breakdownOf(2, 10, { promotion: null, factsOnly: true }),
          },
        ]);

        const result = await actions.updateReservation(id, {
          endDate: THREE_DAYS,
          items: await formLines(id),
        });

        assert.equal(result.error, undefined);
        const [line] = await items(id);
        assert.equal(line?.totalPrice, "30.00");
        assert.equal(line?.pricingBreakdown?.promotion, null);
      });
    });

    describe("a line the edit adds", () => {
      // Priced as the creation prices it: the catalogue, with the promotion in
      // force at the edit's instant, and stored as every creator stores it.
      // Each test stops the clock: the server's instant, and the one the
      // edit page gives the form.
      /** 20 November 2030, 11:00 in Paris. */
      const AT = new Date("2030-11-20T10:00:00.000Z");
      const NEXT_DAY = new Date("2030-11-21T10:00:00.000Z");

      async function at<T>(instant: Date, work: () => Promise<T>): Promise<T> {
        mock.timers.enable({ apis: ["Date"], now: instant });
        try {
          return await work();
        } finally {
          mock.timers.reset();
        }
      }

      /** A kayak at 10.00 a day with this promotion. */
      async function promoted(promotion: { startsOn: string | null; endsOn: string | null }) {
        const kayak = await product();
        await louezDb.db
          .update(louezDb.products)
          .set({ promotion: { percentage: 20, ...promotion } })
          .where(eq(louezDb.products.id, kayak));
        return kayak;
      }

      /** One kayak for two days, created by hand at `instant`. */
      async function createdAt(instant: Date, kayak: string) {
        const created = await at(instant, () =>
          actions.createManualReservation({
            customerId: CUSTOMER,
            startDate: START,
            endDate: TWO_DAYS,
            items: [{ productId: kayak, quantity: 1 }],
            sendConfirmationEmail: false,
          }),
        );
        assert.ok(created.reservationId, JSON.stringify(created));
        return created.reservationId;
      }

      /** The edit at `instant` that adds one more kayak as a line of its own, sent with the total the form shows. */
      async function addedAt(instant: Date, id: string, kayak: string) {
        const shown = await previewOf(id, {
          added: [{ productId: kayak, quantity: 1 }],
          pricedAt: instant,
        });
        const result = await at(instant, async () =>
          actions.updateReservation(id, {
            items: [
              ...(await formLines(id)),
              {
                productId: kayak,
                quantity: 1,
                unitPrice: 10,
                depositPerUnit: 0,
                isManualPrice: false,
                pricingMode: "day" as const,
                productSnapshot: { name: "Kayak" },
              },
            ],
            expectedTotal: Number(shown),
          }),
        );
        return { shown, result };
      }

      /** What a line stores of its price: as every creator stores it. */
      const priceOf = (line: Awaited<ReturnType<typeof items>>[number]) => ({
        unitPrice: line.unitPrice,
        totalPrice: line.totalPrice,
        pricingBreakdown: line.pricingBreakdown,
        taxRate: line.taxRate,
        taxAmount: line.taxAmount,
        priceExclTax: line.priceExclTax,
        totalExclTax: line.totalExclTax,
        taxExempt: line.taxExempt,
      });

      test("under a promotion in force: 16 + 16, the line stored as the creation stored the first", async () => {
        await useStore({});
        const kayak = await promoted({ startsOn: null, endsOn: null });
        const id = await createdAt(AT, kayak);
        const [first] = await items(id);
        assert.ok(first);
        assert.equal(first.totalPrice, "16.00");

        const { shown, result } = await addedAt(AT, id, kayak);

        assert.equal(result.error, undefined);
        const lines = await items(id);
        const addedLine = lines.find((line) => line.id !== first.id);
        assert.ok(addedLine);
        // Two days at 10.00, 20 % off, as the first line.
        assert.deepEqual(priceOf(addedLine), priceOf(first));
        assert.equal((await reservationRow(id)).totalAmount, "32.00");
        assert.equal(shown, "32.00", "the form showed what is written");
      });

      test("no promotion in force at the edit: the added line at its full price, recording none", async () => {
        await useStore({});
        const kayak = await promoted({ startsOn: "2030-11-01", endsOn: "2030-11-19" });
        const id = await createdAt(AT, kayak);

        const { shown, result } = await addedAt(AT, id, kayak);

        assert.equal(result.error, undefined);
        const lines = await items(id);
        assert.deepEqual(
          lines.map((line) => line.totalPrice),
          ["20.00", "20.00"],
        );
        assert.ok(lines.every((line) => line.pricingBreakdown?.promotion === null));
        assert.equal(shown, "40.00");
      });

      test("next to a kept line whose promotion has ended: the kept line keeps it, the added one is at full price", async () => {
        await useStore({});
        const kayak = await promoted({ startsOn: null, endsOn: "2030-11-20" });
        const id = await createdAt(AT, kayak);
        const [kept] = await items(id);
        assert.ok(kept);

        // The next day the promotion is over.
        const { shown, result } = await addedAt(NEXT_DAY, id, kayak);

        assert.equal(result.error, undefined);
        const lines = await items(id);
        const keptAfter = lines.find((line) => line.id === kept.id);
        const addedLine = lines.find((line) => line.id !== kept.id);
        assert.ok(keptAfter && addedLine);
        assert.deepEqual(
          [keptAfter.totalPrice, keptAfter.pricingBreakdown],
          [kept.totalPrice, kept.pricingBreakdown],
        );
        assert.equal(addedLine.totalPrice, "20.00");
        assert.equal(addedLine.pricingBreakdown?.promotion, null);
        assert.equal(shown, "36.00");
        assert.equal((await reservationRow(id)).totalAmount, "36.00");
      });

      test("the store changed its time zone since the booking: the promotion follows the store's day, the days the booking's", async () => {
        const NEW_YORK = "America/New_York";
        const LOS_ANGELES = "America/Los_Angeles";
        // 21 November at 00:30 in New York, still 20 November at 21:30 in Los Angeles.
        const instant = new Date("2030-11-21T05:30:00.000Z");
        // Friday 17:00 to Monday 01:00 in New York: three days billed without Friday.
        // In Los Angeles it ends on Sunday at 22:00: two.
        const FRIDAY = new Date("2031-06-13T21:00:00.000Z");
        const MONDAY = new Date("2031-06-16T05:00:00.000Z");
        const cases = [
          { promotion: { startsOn: null, endsOn: "2030-11-20" }, total: "24.00", percentage: 20 },
          { promotion: { startsOn: "2030-11-21", endsOn: null }, total: "30.00", percentage: null },
        ];
        for (const { promotion, total, percentage } of cases) {
          await useStore({ timezone: LOS_ANGELES, country: "US" });
          const [kept, kayak] = [await product(), await promoted(promotion)];
          const { id } = await booking(
            [{ productId: kept, quantity: 1, totalPrice: "30.00", breakdown: breakdownOf(3, 10) }],
            { start: FRIDAY, end: MONDAY, pickupDayUnbilled: true, pricingTimezone: NEW_YORK },
          );

          const context = await editContext.getDashboardReservationEditContext({
            reservationId: id,
            storeId: STORE,
          });
          assert.ok(context.editable);
          const offered = context.availableProducts.find((row) => row.id === kayak);
          assert.equal(offered?.catalogue.promotionTimezone, LOS_ANGELES);

          const { shown, result } = await addedAt(instant, id, kayak);

          assert.equal(result.error, undefined, JSON.stringify(result));
          const line = (await items(id)).find((item) => item.productId === kayak);
          assert.equal(line?.totalPrice, total);
          assert.equal(line?.pricingBreakdown?.promotion?.percentage ?? null, percentage);
          const row = await reservationRow(id);
          assert.equal(row.pricingTimezone, NEW_YORK);
          assert.equal(shown, row.totalAmount, "the form showed what is written");
        }
      });

      test("before tax, at a half cent: the form's total for the added line is the server's", async () => {
        await useStore({ tax: HT });
        const kayak = await product("5.35");
        await louezDb.db
          .update(louezDb.products)
          .set({ promotion: { percentage: 50, startsOn: null, endsOn: null } })
          .where(eq(louezDb.products.id, kayak));
        const id = await createdAt(AT, kayak);

        const { shown, result } = await addedAt(AT, id, kayak);

        assert.equal(result.error, undefined);
        assert.equal(shown, (await reservationRow(id)).totalAmount);
        const lines = await items(id);
        assert.deepEqual(priceOf(lines[0]!), priceOf(lines[1]!));
      });
    });

    describe("a line whose product was deleted since", () => {
      /**
       * A reservation the store made from the dashboard, over START to `end`:
       * its lines stored as the checkout stores them (`catalogueLineValues`).
       */
      async function dashboardBooking(productIds: string[], end: Date) {
        const result = await actions.createManualReservation({
          customerId: CUSTOMER,
          startDate: START,
          endDate: end,
          items: productIds.map((productId) => ({ productId, quantity: 1 })),
          sendConfirmationEmail: false,
        });
        assert.ok(result.reservationId, JSON.stringify(result));
        return result.reservationId;
      }

      /** The line of `productId` in the reservation. */
      async function lineOf(reservationId: string, productId: string) {
        const line = (await items(reservationId)).find((item) => item.productId === productId);
        assert.ok(line);
        return line;
      }

      /**
       * A line as the checkout writes it (`checkoutLineBreakdown`): `subtotal`
       * for `duration` days of a product at 10.00 a day, with `promotion`
       * when one applied.
       */
      async function checkoutBooking(
        line: {
          subtotal: number;
          duration: number;
          quantity?: number;
          pricingKind?: "duration" | "fixed";
          promotion?: AppliedProductPromotion;
        },
        end: Date,
      ) {
        const gone = await product();
        const breakdown = priceCart.checkoutLineBreakdown(
          { price: 10, pricingMode: "day" },
          {
            productId: gone,
            productName: "Kayak",
            quantity: line.quantity ?? 1,
            pricingKind: line.pricingKind ?? "duration",
            duration: line.duration,
            unitPrice: line.subtotal / (line.quantity ?? 1),
            depositPerUnit: 0,
            subtotal: line.subtotal,
            originalSubtotal: line.promotion?.originalSubtotal ?? line.subtotal,
            savings: line.promotion?.discountAmount ?? 0,
            totalDeposit: 0,
            taxSettings: null,
            billedWindow: null,
            ...(line.promotion ? { promotion: line.promotion } : {}),
          },
          { taxRate: null, taxAmount: null, priceExclTax: null, totalExclTax: null },
        );
        const { id } = await booking(
          [
            {
              productId: gone,
              quantity: line.quantity ?? 1,
              totalPrice: line.subtotal.toFixed(2),
              breakdown,
            },
          ],
          { end },
        );
        await deleteProduct(gone);
        return { id, gone };
      }

      test("untouched while another line changes", async () => {
        await useStore({});
        const [gone, other] = [await product("30.00"), await product()];
        const id = await dashboardBooking([gone, other], THREE_DAYS);
        await deleteProduct(gone);

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [(await lineOf(id, other)).id]: 2 }),
        });

        assert.equal(result.error, undefined);
        // Untouched, it keeps its stored price (the rule of a line the edit does not change).
        assert.equal((await lineOf(id, gone)).totalPrice, "90.00");
      });

      test("its quantity changed", async () => {
        await useStore({});
        const [gone, other] = [await product("30.00"), await product()];
        const id = await dashboardBooking([gone, other], THREE_DAYS);
        await deleteProduct(gone);
        const goneId = (await lineOf(id, gone)).id;
        const shown = await previewOf(id, { quantities: { [goneId]: 2 } });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [goneId]: 2 }),
        });

        assert.equal(result.error, undefined);
        // 180.00 for the line, the other kept at 30.00.
        assert.equal(shown, "210.00");
        assert.equal(
          shown,
          (await reservationRow(id)).totalAmount,
          "the form showed what is written",
        );
        // Its price per unit for the whole window, 90.00, twice.
        const line = await lineOf(id, gone);
        assert.equal(line.totalPrice, "180.00");
        assert.equal(line.unitPrice, "90.00");
      });

      test("its quantity changed: its stored total in proportion, rounded once", async () => {
        await useStore({});
        // 100.00 for three units, as the checkout recorded it.
        const { id, gone } = await checkoutBooking(
          { subtotal: 100, duration: 3, quantity: 3 },
          THREE_DAYS,
        );
        const goneId = (await lineOf(id, gone)).id;
        const shown = await previewOf(id, { quantities: { [goneId]: 4 } });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [goneId]: 4 }),
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, undefined);
        // 100.00 × 4 / 3, rounded once: 133.33 (never 33.33 × 4), its unit price as stored.
        const line = await lineOf(id, gone);
        assert.deepEqual([line.totalPrice, line.unitPrice], ["133.33", "33.33"]);
        assert.equal(shown, "133.33");
      });

      test("a fixed-price line: kept exactly when its window moves, in proportion when its quantity changes", async () => {
        await useStore({});
        // Three units at a fixed price, 15.01 in all, as the checkout recorded it.
        const { id, gone } = await checkoutBooking(
          { subtotal: 15.01, duration: 1, quantity: 3, pricingKind: "fixed" },
          THREE_DAYS,
        );
        const before = await lineOf(id, gone);

        const moved = await actions.updateReservation(id, {
          endDate: FOUR_DAYS,
          items: await formLines(id),
        });

        assert.equal(moved.error, undefined);
        const kept = await lineOf(id, gone);
        assert.deepEqual(
          [kept.totalPrice, kept.unitPrice, kept.pricingBreakdown],
          [before.totalPrice, before.unitPrice, before.pricingBreakdown],
        );
        assert.equal(kept.totalPrice, "15.01");

        const more = await actions.updateReservation(id, {
          endDate: new Date(START.getTime() + 5 * DAY),
          items: await formLines(id, { [kept.id]: 4 }),
        });

        assert.equal(more.error, undefined);
        // 15.01 × 4 / 3, rounded once.
        assert.equal((await lineOf(id, gone)).totalPrice, "20.01");
      });

      test("a fixed-price line the dashboard created: kept exactly when its window moves, in proportion when its quantity changes", async () => {
        await useStore({});
        const gone = await product("15.01");
        await louezDb.db
          .update(louezDb.products)
          .set({ pricingKind: "fixed" })
          .where(eq(louezDb.products.id, gone));
        const id = await dashboardBooking([gone], THREE_DAYS);
        await deleteProduct(gone);
        const before = await lineOf(id, gone);

        const moved = await actions.updateReservation(id, {
          endDate: FOUR_DAYS,
          items: await formLines(id),
        });

        assert.equal(moved.error, undefined);
        const kept = await lineOf(id, gone);
        assert.deepEqual(
          [kept.totalPrice, kept.unitPrice, kept.pricingBreakdown],
          [before.totalPrice, before.unitPrice, before.pricingBreakdown],
        );
        const shown = await previewOf(id, { quantities: { [kept.id]: 3 } });
        const more = await actions.updateReservation(id, {
          items: await formLines(id, { [kept.id]: 3 }),
          expectedTotal: Number(shown),
        });

        assert.equal(more.error, undefined);
        assert.equal((await lineOf(id, gone)).totalPrice, "45.03");
        assert.equal(shown, "45.03");
      });

      test("a price typed on a fixed-price line stays one amount, for a line the dashboard created and for one the checkout did", async () => {
        await useStore({});
        // 30.00 once, over three days; then the product is deleted.
        const fromDashboard = await product("30.00");
        await louezDb.db
          .update(louezDb.products)
          .set({ pricingKind: "fixed" })
          .where(eq(louezDb.products.id, fromDashboard));
        const dashboardId = await dashboardBooking([fromDashboard], THREE_DAYS);
        await deleteProduct(fromDashboard);
        const checkout = await checkoutBooking(
          { subtotal: 30, duration: 1, pricingKind: "fixed" },
          THREE_DAYS,
        );

        for (const [id, gone] of [
          [dashboardId, fromDashboard],
          [checkout.id, checkout.gone],
        ] as const) {
          const line = await lineOf(id, gone);
          // The store types 20 in the line's price field: 20.00, not 20.00 a day.
          const shown = await previewOf(id, { typed: { [line.id]: 20 } });
          const result = await actions.updateReservation(id, {
            items: (await formLines(id)).map((item) =>
              item.id === line.id ? { ...item, unitPrice: 20, isManualPrice: true } : item,
            ),
            expectedTotal: Number(shown),
          });

          assert.equal(result.error, undefined);
          const written = await lineOf(id, gone);
          assert.deepEqual(
            [shown, written.totalPrice, written.pricingBreakdown?.pricingKind],
            ["20.00", "20.00", "fixed"],
          );
          assert.equal((await reservationRow(id)).totalAmount, "20.00");
        }
      });

      test("a line priced by its duration whose window moved: refused with its own message, nothing written", async () => {
        await useStore({});
        const [gone, other] = [await product("30.00"), await product()];
        const id = await dashboardBooking([gone, other], THREE_DAYS);
        await deleteProduct(gone);
        const before = await reservationRow(id);
        // The form shows the line at its stored total, and sends the total it shows.
        const shown = await previewOf(id, { end: FOUR_DAYS });

        const result = await actions.updateReservation(id, {
          endDate: FOUR_DAYS,
          items: await formLines(id),
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, "errors.editProductGonePriceUnknown");
        assert.equal((await lineOf(id, gone)).totalPrice, "90.00");
        const after = await reservationRow(id);
        assert.deepEqual(
          [after.endDate.getTime(), after.totalAmount],
          [before.endDate.getTime(), before.totalAmount],
        );
      });

      test("the same, by a date change alone, and for the checkout's breakdown", async () => {
        await useStore({});
        const dashboard = await product("30.00");
        const fromDashboard = await dashboardBooking([dashboard], THREE_DAYS);
        await deleteProduct(dashboard);
        const fromCheckout = await checkoutBooking({ subtotal: 20, duration: 2 }, TWO_DAYS);

        for (const id of [fromDashboard, fromCheckout.id]) {
          const result = await actions.updateReservation(id, { endDate: FOUR_DAYS });
          assert.equal(result.error, "errors.editProductGonePriceUnknown");
        }
      });

      test("the store's way out: the line's price typed by hand, then the dates changed", async () => {
        await useStore({});
        const [gone, other] = [await product("30.00"), await product()];
        const id = await dashboardBooking([gone, other], THREE_DAYS);
        await deleteProduct(gone);
        const goneId = (await lineOf(id, gone)).id;

        // The form's line made a typed price: 30.00 a day.
        const lines = (await formLines(id)).map((line) =>
          line.id === goneId ? { ...line, isManualPrice: true, unitPrice: 30 } : line,
        );
        const result = await actions.updateReservation(id, { endDate: FOUR_DAYS, items: lines });

        assert.equal(result.error, undefined);
        const line = await lineOf(id, gone);
        assert.equal(line.totalPrice, "120.00");
        assert.equal(line.pricingBreakdown?.isManualOverride, true);
      });
    });

    describe("a price typed by hand", () => {
      test("its total rounded once, as the form rounds it: the edit is written as previewed", async () => {
        await useStore({});
        const kayak = await product();
        // A typed price for one day, two units, 0.03 in all: the form reads 0.015 each.
        const { id, itemIds } = await booking(
          [
            {
              productId: kayak,
              quantity: 2,
              totalPrice: "0.03",
              breakdown: breakdownOf(1, 0.015, { isManualOverride: true }),
            },
          ],
          { end: new Date(START.getTime() + DAY) },
        );
        const quantities = { [itemIds[0]!]: 3 };
        const shown = await previewOf(id, { quantities });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, quantities),
          expectedTotal: Number(shown),
        });

        // 0.015 × 3 = 0.045, rounded half away from zero on both sides.
        assert.equal(shown, "0.05");
        assert.equal(result.error, undefined);
        assert.equal((await items(id))[0]?.totalPrice, "0.05");
        assert.equal((await reservationRow(id)).totalAmount, "0.05");
      });
    });

    describe("a reservation in a currency without decimals", () => {
      const inYen = (reservationId: string) =>
        louezDb.db
          .update(louezDb.reservations)
          .set({ currency: "JPY" })
          .where(eq(louezDb.reservations.id, reservationId));

      test("a line the edit does not change keeps its amounts to the last digit stored", async () => {
        await useStore({ currency: "JPY" });
        const [kept, other] = [await product("100.50"), await product("100.00")];
        const { id, itemIds } = await booking([
          { productId: kept, quantity: 1, totalPrice: "100.50" },
          { productId: other, quantity: 1, totalPrice: "200.00" },
        ]);
        await inYen(id);

        const result = await actions.updateReservation(id, {
          items: await formLines(id, { [itemIds[1]!]: 2 }),
        });

        assert.equal(result.error, undefined);
        const line = (await items(id)).find((item) => item.id === itemIds[0]);
        assert.deepEqual([line?.unitPrice, line?.totalPrice], ["100.50", "100.50"]);
      });

      test("a line priced again from a catalogue price with decimals is accepted, at the catalogue's amount", async () => {
        await useStore({ currency: "JPY" });
        const kayak = await product("100.25");
        const { id, itemIds } = await booking([
          { productId: kayak, quantity: 1, totalPrice: "200.50" },
        ]);
        await inYen(id);
        const quantities = { [itemIds[0]!]: 3 };
        const shown = await previewOf(id, { quantities });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, quantities),
          expectedTotal: Number(shown),
        });

        // 100.25 a day, two days, three units: 601.50, as the catalogue prices it under the locks.
        assert.equal(result.error, undefined);
        assert.equal((await items(id))[0]?.totalPrice, "601.50");
        assert.equal(
          shown,
          (await reservationRow(id)).totalAmount,
          "the form showed what is written",
        );
      });
    });

    describe("a line the store did not type, through the form's own payload", () => {
      /**
       * The edit form's lines, read from the edit context as the page reads
       * it (`getDashboardReservationEditContext`) and built by the form's own
       * `toEditableItem`; `quantities` changed as the store changes them, then
       * every line's price and total fields left as they showed: they commit
       * on blur (`InputPrice`), what they showed, to the cent.
       */
      async function formPayloadAfterBlur(
        reservationId: string,
        quantities: Record<string, number> = {},
      ) {
        const context = await editContext.getDashboardReservationEditContext({
          reservationId,
          storeId: STORE,
        });
        assert.ok(context.editable);
        const { reservation } = context;
        const start = reservation.startDate;
        const end = reservation.endDate;
        return reservation.items
          .map((item) => editableItems.toEditableItem(item, start, end))
          .map((item) => ({ ...item, quantity: quantities[item.id] ?? item.quantity }))
          .map((item) => {
            const shown = calculateEditableItemPrice(item, start, end, undefined, false, "EUR");
            const shownUnitPrice = item.isManualPrice ? item.unitPrice : shown.effectiveUnitPrice;
            const afterUnit = editableItems.withUnitPriceCommitted(item, {
              price: Number(shownUnitPrice.toFixed(2)),
              shownUnitPrice,
              pricingMode: shown.displayPricingMode,
            });
            return editableItems.withTotalPriceCommitted(afterUnit, {
              totalPrice: Number(shown.totalPrice.toFixed(2)),
              shownTotalPrice: shown.totalPrice,
              pricingMode: shown.displayPricingMode,
              duration: shown.displayDuration,
            });
          })
          .map(editableItems.toReservationItemPayload);
      }

      test("a dashboard creation, then another line's quantity changed: the untouched line keeps its price, breakdown and mark", async () => {
        await useStore({});
        const [a, b] = [await product("10.00"), await product("8.00")];
        const created = await actions.createManualReservation({
          customerId: CUSTOMER,
          startDate: START,
          endDate: TWO_DAYS,
          items: [
            { productId: a, quantity: 1 },
            { productId: b, quantity: 2 },
          ],
          sendConfirmationEmail: false,
        });
        assert.ok(created.reservationId, JSON.stringify(created));
        const id = created.reservationId;
        const before = await items(id);
        const lineA = before.find((item) => item.productId === a);
        const lineB = before.find((item) => item.productId === b);
        assert.ok(lineA && lineB);

        const payload = await formPayloadAfterBlur(id, { [lineA.id]: 2 });
        // The form sends no line the store did not type as typed.
        assert.deepEqual(
          payload.map((line) => line.isManualPrice),
          [false, false],
        );
        const result = await actions.updateReservation(id, { items: payload });

        assert.equal(result.error, undefined);
        const after = await items(id);
        const afterB = after.find((item) => item.id === lineB.id);
        assert.ok(afterB);
        // B as the creation wrote it: 2 × 8.00 × 2 days, its unit price for the whole window.
        assert.equal(afterB.totalPrice, "32.00");
        assert.equal(afterB.unitPrice, lineB.unitPrice);
        assert.deepEqual(afterB.pricingBreakdown, lineB.pricingBreakdown);
        // A priced again from its product, not typed.
        const afterA = after.find((item) => item.id === lineA.id);
        assert.ok(afterA);
        assert.notEqual(pricingBasisOf(afterA.pricingBreakdown)?.isManualOverride, true);
        assert.equal(afterA.totalPrice, "40.00");
      });

      test("a dashboard creation, then its dates moved and a quantity changed: priced again, the form showed what is written", async () => {
        await useStore({ tax: HT });
        const [a, b] = [await product("5.35"), await product("8.00")];
        await louezDb.db
          .update(louezDb.products)
          .set({ promotion: { percentage: 50, startsOn: null, endsOn: null } })
          .where(eq(louezDb.products.id, a));
        const created = await actions.createManualReservation({
          customerId: CUSTOMER,
          startDate: START,
          endDate: TWO_DAYS,
          items: [
            { productId: a, quantity: 1 },
            { productId: b, quantity: 2 },
          ],
          sendConfirmationEmail: false,
        });
        assert.ok(created.reservationId, JSON.stringify(created));
        const id = created.reservationId;
        const lineB = (await items(id)).find((item) => item.productId === b);
        assert.ok(lineB);

        const shown = await previewOf(id, { end: THREE_DAYS, quantities: { [lineB.id]: 3 } });
        const result = await actions.updateReservation(id, {
          endDate: THREE_DAYS,
          items: await formLines(id, { [lineB.id]: 3 }),
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, undefined);
        const after = await items(id);
        // A: three days at 5.35, 16.05, less the 50 % it recorded (8.03): 8.02; B: three for three days at 8.00.
        assert.deepEqual(
          Object.fromEntries(after.map((item) => [item.productId, item.totalPrice])),
          { [a]: "8.02", [b]: "72.00" },
        );
        assert.equal(shown, (await reservationRow(id)).totalAmount);
      });
    });

    describe("the form edits the reservation it loaded, or nothing", () => {
      /** Two lines, A at 10.00 and B at 8.00 a day, for two days, made from the dashboard. */
      async function dashboardTwoLines() {
        await useStore({});
        const [a, b] = [await product("10.00"), await product("8.00")];
        const created = await actions.createManualReservation({
          customerId: CUSTOMER,
          startDate: START,
          endDate: TWO_DAYS,
          items: [
            { productId: a, quantity: 1 },
            { productId: b, quantity: 1 },
          ],
          sendConfirmationEmail: false,
        });
        assert.ok(created.reservationId, JSON.stringify(created));
        const id = created.reservationId;
        const lines = await items(id);
        const lineA = lines.find((item) => item.productId === a);
        const lineB = lines.find((item) => item.productId === b);
        assert.ok(lineA && lineB);
        return { id, lineA, lineB };
      }

      /**
       * An edit form opened now, as the page opens it: the reservation's
       * token from the edit context, and its lines as the form sends them
       * once `quantities` are changed.
       */
      async function openForm(reservationId: string) {
        const context = await editContext.getDashboardReservationEditContext({
          reservationId,
          storeId: STORE,
        });
        assert.ok(context.editable);
        const { reservation } = context;
        const loaded = reservation.items.map((item) =>
          editableItems.toEditableItem(item, reservation.startDate, reservation.endDate),
        );
        return {
          save: (quantities: Record<string, number>) =>
            actions.updateReservation(reservationId, {
              startDate: reservation.startDate,
              endDate: reservation.endDate,
              items: loaded
                .map((item) => ({ ...item, quantity: quantities[item.id] ?? item.quantity }))
                .map(editableItems.toReservationItemPayload),
              loadedEditToken: reservation.editToken,
            }),
        };
      }

      /** What an edit can overwrite, to compare before and after a refusal. */
      const stateOf = async (reservationId: string) => {
        const row = await reservationRow(reservationId);
        return {
          window: [row.startDate.getTime(), row.endDate.getTime()],
          totals: [row.subtotalAmount, row.totalAmount, row.depositAmount],
          lines: (await items(reservationId)).map((item) => [
            item.id,
            item.quantity,
            item.unitPrice,
            item.totalPrice,
            item.pricingBreakdown,
          ]),
        };
      };

      test("two tabs: the second saves the lines it loaded over the first's save: refused, nothing written", async () => {
        const { id, lineA, lineB } = await dashboardTwoLines();
        const tab1 = await openForm(id);
        const tab2 = await openForm(id);

        assert.equal((await tab1.save({ [lineB.id]: 2 })).error, undefined);
        const afterTab1 = await stateOf(id);
        // Tab 2 still holds B at one: saving A at two would put B back to one.
        const result = await tab2.save({ [lineA.id]: 2 });

        assert.equal(result.error, "errors.reservationChangedMeanwhile");
        assert.deepEqual(await stateOf(id), afterTab1);
        const quantities = (await items(id)).map((item) => [item.id, item.quantity]);
        assert.deepEqual(
          quantities,
          [
            [lineA.id, 1],
            [lineB.id, 2],
          ].sort(([x], [y]) => String(x).localeCompare(String(y))),
        );
      });

      test("nothing changed since the form loaded: accepted", async () => {
        const { id, lineA } = await dashboardTwoLines();
        const form = await openForm(id);

        assert.equal((await form.save({ [lineA.id]: 2 })).error, undefined);
        assert.equal((await lineOf(id, lineA.id)).quantity, 2);
      });

      test("only a payment recorded since the form loaded: accepted", async () => {
        const { id, lineA } = await dashboardTwoLines();
        const form = await openForm(id);
        const paid = await actions.recordPayment(id, {
          type: "rental",
          amount: "10.00",
          method: "cash",
        });
        assert.equal(paid.error, undefined, JSON.stringify(paid));

        assert.equal((await form.save({ [lineA.id]: 2 })).error, undefined);
        assert.equal((await lineOf(id, lineA.id)).quantity, 2);
      });

      test("the API's date change moved the window since the form loaded: refused, nothing written", async () => {
        const { id, lineA } = await dashboardTwoLines();
        const form = await openForm(id);
        // An agent moves the reservation to three days.
        await reservationDates.changeReservationDates(
          {
            storeId: STORE,
            userId: null,
            credential: { kind: "session", id: null },
            transport: "rpc",
            customers: true,
            reader: {
              storeId: STORE,
              currency: "EUR",
              timezone: null,
              customers: true,
              payments: true,
              depositReturnDeadline: null,
              testReservations: true,
            },
            store: {
              id: STORE,
              name: "Edit line prices",
              slug: "edit-line-prices",
              ownerUserId: "owner_line_prices",
            },
            ports: {
              afterCommit: () => {},
              dispatchEffects: () => {},
              emailConfigured: () => false,
            },
          },
          { id, endDate: THREE_DAYS, notifyCustomer: false },
        );
        const moved = await stateOf(id);
        assert.equal(moved.window[1], THREE_DAYS.getTime());

        // The form still holds the two days it read, and would put them back.
        const result = await form.save({ [lineA.id]: 2 });

        assert.equal(result.error, "errors.reservationChangedMeanwhile");
        assert.deepEqual(await stateOf(id), moved);
      });

      /** A line of the reservation, by its id. */
      async function lineOf(reservationId: string, itemId: string) {
        const line = (await items(reservationId)).find((item) => item.id === itemId);
        assert.ok(line);
        return line;
      }
    });

    describe("the total the form shows is the total written, or the edit is refused", () => {
      /** Two lines of two days at 10.00 a day: the form reads them, then shows B's quantity at two. */
      async function formShowingB() {
        await useStore({});
        const [a, b] = [await product(), await product()];
        const { id } = await booking([
          { productId: a, quantity: 1, totalPrice: "20.00" },
          { productId: b, quantity: 1, totalPrice: "20.00" },
        ]);
        const lineB = (await items(id)).find((item) => item.productId === b);
        assert.ok(lineB);
        const quantities = { [lineB.id]: 2 };
        // What the form shows and what it sends, read now.
        const shown = await previewOf(id, { quantities });
        const sent = await formLines(id, quantities);
        return { id, a, shown, sent };
      }

      test("unchanged meanwhile: the total shown is written", async () => {
        const { id, shown, sent } = await formShowingB();
        assert.equal(shown, "60.00");

        const result = await actions.updateReservation(id, {
          items: sent,
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, undefined);
        assert.equal((await reservationRow(id)).totalAmount, "60.00");
      });

      test("another edit priced a line again meanwhile: refused, nothing written", async () => {
        const { id, a, shown, sent } = await formShowingB();
        // Meanwhile, the product of A costs 15.00, and another editor changes A's
        // quantity to two and back: A is priced again, at 30.00.
        await louezDb.db
          .update(louezDb.products)
          .set({ price: "15.00" })
          .where(eq(louezDb.products.id, a));
        const lineA = (await items(id)).find((item) => item.productId === a);
        assert.ok(lineA);
        for (const quantity of [2, 1]) {
          const other = await actions.updateReservation(id, {
            items: await formLines(id, { [lineA.id]: quantity }),
          });
          assert.equal(other.error, undefined);
        }
        assert.equal((await reservationRow(id)).totalAmount, "50.00");

        const result = await actions.updateReservation(id, {
          items: sent,
          expectedTotal: Number(shown),
        });

        // It would write 70.00 where the form showed 60.00.
        assert.equal(result.error, "errors.reservationChangedMeanwhile");
        assert.equal((await reservationRow(id)).totalAmount, "50.00");
      });
    });

    describe("a store that changed its time zone since the booking", () => {
      const PARIS = "Europe/Paris";
      const LOS_ANGELES = "America/Los_Angeles";
      // Friday 17:00 to Monday 08:00 in Paris: three days billed without Friday.
      // In Los Angeles it ends on Sunday at 23:00: two.
      const FRIDAY = new Date("2031-06-13T15:00:00.000Z");
      const MONDAY = new Date("2031-06-16T06:00:00.000Z");

      /** Two lines over that weekend, 20.00 a day each: priced in Paris, edited in Los Angeles. */
      async function bookedInParis() {
        await useStore({ timezone: LOS_ANGELES, country: "US" });
        const [a, b] = [await product("20.00"), await product("20.00")];
        const line = { quantity: 1, totalPrice: "60.00", breakdown: breakdownOf(3, 20) };
        const { id } = await booking(
          [
            { productId: a, ...line },
            { productId: b, ...line },
          ],
          { start: FRIDAY, end: MONDAY, pickupDayUnbilled: true, pricingTimezone: PARIS },
        );
        const lineB = (await items(id)).find((item) => item.productId === b);
        assert.ok(lineB);
        return { id, a, b, lineB };
      }

      const totalsOf = async (id: string) =>
        new Map((await items(id)).map((line) => [line.productId, line.totalPrice]));

      test("a quantity changed: the days stay those of the booking, and the form shows the same total", async () => {
        const { id, a, b, lineB } = await bookedInParis();
        const quantities = { [lineB.id]: 2 };
        const shown = await previewOf(id, { quantities });

        const result = await actions.updateReservation(id, {
          items: await formLines(id, quantities),
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, undefined, JSON.stringify(result));
        const totals = await totalsOf(id);
        assert.deepEqual([totals.get(a), totals.get(b)], ["60.00", "120.00"]);
        const row = await reservationRow(id);
        assert.deepEqual([row.totalAmount, row.pricingTimezone], ["180.00", PARIS]);
      });

      test("the edit form reads the zone of the price, not the store's", async () => {
        const { id } = await bookedInParis();
        const context = await editContext.getDashboardReservationEditContext({
          reservationId: id,
          storeId: STORE,
        });
        assert.ok(context.editable);
        assert.equal(context.reservation.pricingTimezone, PARIS);
      });

      test("new dates: counted in the store's own zone, as the form shows", async () => {
        const { id, a, b } = await bookedInParis();
        const end = new Date(MONDAY.getTime() + DAY);
        const shown = await previewOf(id, { end });

        const result = await actions.updateReservation(id, {
          endDate: end,
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, undefined, JSON.stringify(result));
        // To Monday 23:00 in Los Angeles: Saturday, Sunday and Monday.
        const totals = await totalsOf(id);
        assert.deepEqual([totals.get(a), totals.get(b)], ["60.00", "60.00"]);
        const row = await reservationRow(id);
        assert.deepEqual([row.totalAmount, row.pricingTimezone], ["120.00", LOS_ANGELES]);
        assert.equal(shown, row.totalAmount);
      });
    });

    describe("the pickup day turned on or off", () => {
      const PARIS = "Europe/Paris";
      // Friday 17:00 to Sunday 18:00, Paris: 49 hours, Saturday and Sunday billed without Friday.
      const FRIDAY_EVENING = new Date("2031-06-13T15:00:00.000Z");
      const SUNDAY_EVENING = new Date("2031-06-15T16:00:00.000Z");
      const SUNDAY_LATER = new Date("2031-06-15T17:00:00.000Z");
      const hourly = (hours: number, price: number) =>
        breakdownOf(hours, price, { pricingMode: "hour" });

      test("alone, it keeps an hourly line at its stored price, whatever its catalogue price did since", async () => {
        await useStore({ timezone: PARIS });
        const board = await product("4.00", "hour");
        const kayak = await product("20.00", "day");
        // Booked at 4.00 an hour for 49 hours, and 3 days at 20.00.
        const { id } = await booking(
          [
            { productId: board, quantity: 1, totalPrice: "196.00", breakdown: hourly(49, 4) },
            { productId: kayak, quantity: 1, totalPrice: "60.00", breakdown: breakdownOf(3, 20) },
          ],
          { start: FRIDAY_EVENING, end: SUNDAY_EVENING },
        );
        await louezDb.db
          .update(louezDb.products)
          .set({ price: "5.00" })
          .where(eq(louezDb.products.id, board));

        const shown = await previewOf(id, { pickupDayUnbilled: true });
        const result = await actions.updateReservation(id, {
          pickupDayUnbilled: true,
          expectedTotal: Number(shown),
        });

        assert.equal(result.error, undefined, JSON.stringify(result));
        // The board as booked; the kayak billed Saturday and Sunday.
        assert.deepEqual(
          (await items(id)).map((line) => [line.productId, line.totalPrice]),
          [
            [board, "196.00"],
            [kayak, "40.00"],
          ],
        );
        const row = await reservationRow(id);
        assert.equal(row.pickupDayUnbilled, true);
        assert.equal(row.totalAmount, "236.00");
        assert.equal(shown, row.totalAmount, "the form showed what is written");
      });

      test("on a marketplace booking: refused, nothing written, and the form does not offer it", async () => {
        await useStore({ timezone: PARIS });
        const kayak = await product("20.00", "day");
        // Booked on the storefront through the marketplace's link.
        const { id } = await booking(
          [{ productId: kayak, quantity: 1, totalPrice: "60.00", breakdown: breakdownOf(3, 20) }],
          { start: FRIDAY_EVENING, end: SUNDAY_EVENING, salesChannel: "marketplace" },
        );
        const stored = await reservationRow(id);

        const result = await actions.updateReservation(id, { pickupDayUnbilled: true });

        assert.equal(result.error, "errors.pickupDayUnbilledMarketplace");
        assert.deepEqual(await reservationRow(id), stored);
        const context = await editContext.getDashboardReservationEditContext({
          reservationId: id,
          storeId: STORE,
        });
        assert.ok(context.editable);
        assert.equal(context.reservation.marketplaceBooking, true);
      });

      test("with durations rounded up to whole days, a mixed cart is priced as the checkout prices it", async () => {
        await useStore({ timezone: PARIS, durationRounding: "ceil_day" });
        // Rates: 5.00 an hour, 20.00 a day. 49 hours round up to 3 days: 72 hours, 3 days.
        const board = await product("5.00", "hour", 60);
        const kayak = await product("20.00", "day", 1440);
        const { id } = await booking(
          [
            { productId: board, quantity: 1, totalPrice: "360.00", breakdown: hourly(72, 5) },
            { productId: kayak, quantity: 1, totalPrice: "60.00", breakdown: breakdownOf(3, 20) },
          ],
          { start: FRIDAY_EVENING, end: SUNDAY_EVENING },
        );

        // Turned on alone: the board kept, the kayak billed Saturday and Sunday.
        const toggled = await previewOf(id, { pickupDayUnbilled: true });
        const first = await actions.updateReservation(id, {
          pickupDayUnbilled: true,
          expectedTotal: Number(toggled),
        });
        assert.equal(first.error, undefined, JSON.stringify(first));
        assert.equal(toggled, "400.00");
        assert.equal((await reservationRow(id)).totalAmount, "400.00");

        // An hour later on Sunday: both lines priced again, the board's 50 hours still 3 days.
        const moved = await previewOf(id, { end: SUNDAY_LATER });
        const second = await actions.updateReservation(id, {
          endDate: SUNDAY_LATER,
          items: await formLines(id),
          expectedTotal: Number(moved),
        });
        assert.equal(second.error, undefined, JSON.stringify(second));
        assert.equal(moved, "400.00");
        assert.deepEqual(
          (await items(id)).map((line) => [line.productId, line.totalPrice]),
          [
            [board, "360.00"],
            [kayak, "40.00"],
          ],
        );
      });
    });
  },
);
