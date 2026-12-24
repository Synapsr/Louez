import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// A cart's dates sent without an offset are on the store's clock, for everything the
// checkout decides: stock, the unbilled pickup day, the price and the period written.
// The server runs in UTC, the store is in Los Angeles.

process.env.TZ = "UTC";

// The checkout modules import Next.js-only guards and the file storage SDK.
// Plain Node is already a server, and these tests store no file.
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    return specifier === "server-only" || specifier === "@/lib/storage/files"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context);
  },
});

const STORE = "store_clock";
const BIKE = "prd_clock_bike";
const LAST_KAYAK = "prd_clock_kayak";
const FIXED_KIT = "prd_clock_kit";

// Monday 1 July 2030 at 18:00 to Wednesday 3 July at 20:00 in Los Angeles (UTC-7): past
// the 17:00 cutoff there, at 11:00 if the same text were read in UTC.
const LOCAL = { startDate: "2030-07-01T18:00:00", endDate: "2030-07-03T20:00:00" };
const EXACT = { startDate: "2030-07-02T01:00:00.000Z", endDate: "2030-07-04T03:00:00.000Z" };

// Sunday 10 March 2030: clocks in Los Angeles go from 02:00 to 03:00, so 02:45 is 03:45
// there. Periods in order as written, which end before they start, or as they start.
const SPRING_FORWARD = [
  { startDate: "2030-03-10T02:45:00", endDate: "2030-03-10T03:15:00" },
  { startDate: "2030-03-10T02:15:00", endDate: "2030-03-10T03:15:00" },
];

describe(
  "a checkout's dates on the store's clock (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let creation: typeof import("./create-reservation");
    let promo: typeof import("@louez/api/services/promo");

    const settings = {
      reservationMode: "request" as const,
      currency: "USD",
      timezone: "America/Los_Angeles",
      advanceNoticeMinutes: 0,
      pendingBlocksAvailability: false,
      pickupDayUnbilled: { enabled: true, cutoffTime: "17:00" },
    };

    before(async () => {
      database = await createTestDatabase("checkout_store_clock");
      louezDb = await import("@louez/db");
      creation = await import("./create-reservation");
      await import("@louez/mcp/testing/cjs-named-exports");
      promo = await import("@louez/api/services/promo");
      const { db } = louezDb;
      await db
        .insert(louezDb.stores)
        .values({ id: STORE, userId: "owner", name: "Clock", slug: "checkout-clock", settings });
      await db.insert(louezDb.products).values(
        [BIKE, LAST_KAYAK, FIXED_KIT].map((id) => ({
          id,
          storeId: STORE,
          name: id,
          price: "10.00",
          pricingKind: id === FIXED_KIT ? ("fixed" as const) : ("duration" as const),
          pricingMode: "day" as const,
          quantity: id === LAST_KAYAK ? 1 : 5,
        })),
      );
      await db.insert(louezDb.promoCodes).values({
        id: "promo_clock",
        storeId: STORE,
        code: "TEN",
        type: "percentage",
        value: "10.00",
      });
      // The only kayak leaves again on Wednesday at 15:00 in Los Angeles, 22:00 UTC.
      await db.insert(louezDb.customers).values({
        id: "cus_clock",
        storeId: STORE,
        email: "grace@clock.test",
        firstName: "Grace",
        lastName: "Hopper",
      });
      await db.insert(louezDb.reservations).values({
        id: "res_clock",
        storeId: STORE,
        customerId: "cus_clock",
        number: "R-CLOCK",
        status: "confirmed",
        startDate: new Date("2030-07-03T22:00:00Z"),
        endDate: new Date("2030-07-05T22:00:00Z"),
        subtotalAmount: "20.00",
        depositAmount: "0.00",
        totalAmount: "20.00",
      });
      await db.insert(louezDb.reservationItems).values({
        reservationId: "res_clock",
        productId: LAST_KAYAK,
        quantity: 1,
        unitPrice: "10.00",
        depositPerUnit: "0.00",
        totalPrice: "20.00",
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    const cart = (productId: string, dates: typeof LOCAL) => ({
      storeId: STORE,
      source: "online" as const,
      items: [{ productId, quantity: 1, ...dates, unitPrice: 10, depositPerUnit: 0 }],
    });

    test("the evening pickup is unbilled, priced and written for the store's period", async () => {
      const result = await creation.createReservation({
        ...cart(BIKE, LOCAL),
        customer: { email: "ada@clock.test", firstName: "Ada", lastName: "Lovelace" },
        subtotalAmount: 20,
        depositAmount: 0,
        totalAmount: 20,
      });
      assert.ok(result.ok, JSON.stringify(result));

      const [written] = await louezDb.db
        .select()
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, result.reservationId));
      assert.equal(written?.startDate.toISOString(), EXACT.startDate);
      assert.equal(written?.endDate.toISOString(), EXACT.endDate);
      assert.equal(written?.pickupDayUnbilled, true);
      // Tuesday and Wednesday: the 50 hours would bill three days without the rule.
      assert.equal(written?.subtotalAmount, "20.00");
    });

    test("the quote and the promo check price the same text as the same moments", async () => {
      for (const dates of [LOCAL, EXACT]) {
        const quoted = await creation.quoteReservation(cart(BIKE, dates));
        assert.ok(quoted.ok, JSON.stringify(quoted));
        assert.equal(quoted.quote.subtotal, 20);

        const checked = await promo.validateStorefrontPromoCode(louezDb.db, {
          storeId: STORE,
          code: "TEN",
          lines: [{ productId: BIKE, quantity: 1, ...dates }],
          timezone: settings.timezone,
          pickupDayUnbilled: settings.pickupDayUnbilled,
        });
        assert.ok(checked.ok, JSON.stringify(checked));
        assert.equal(checked.promo.subtotal, 20);
        assert.equal(checked.promo.discountAmount, 2);
      }
    });

    test("stock is checked over the store's period", async () => {
      const result = await creation.createReservation({
        ...cart(LAST_KAYAK, LOCAL),
        customer: { email: "ada@clock.test", firstName: "Ada", lastName: "Lovelace" },
        subtotalAmount: 20,
        depositAmount: 0,
        totalAmount: 20,
      });
      assert.ok(!result.ok);
      assert.equal(result.error, "errors.productNoLongerAvailable");
    });

    test("a date that is none is refused before anything is read from it", async () => {
      const quoted = await creation.quoteReservation(
        cart(BIKE, { ...LOCAL, startDate: "2030-02-30T18:00:00" }),
      );
      assert.ok(!quoted.ok);
      assert.equal(quoted.error, "errors.invalidData");
    });

    // A fixed price does not depend on the length: nothing else would stop it.
    const checkPromo = (dates: typeof LOCAL) =>
      promo.validateStorefrontPromoCode(louezDb.db, {
        storeId: STORE,
        code: "TEN",
        lines: [{ productId: FIXED_KIT, quantity: 1, ...dates }],
        timezone: settings.timezone,
        pickupDayUnbilled: settings.pickupDayUnbilled,
      });
    const book = (dates: typeof LOCAL) =>
      creation.createReservation({
        ...cart(FIXED_KIT, dates),
        customer: { email: "mary@clock.test", firstName: "Mary", lastName: "Jackson" },
        subtotalAmount: 10,
        depositAmount: 0,
        totalAmount: 10,
      });

    test("a period the clock change turns around is not quoted", async () => {
      for (const dates of SPRING_FORWARD) {
        const quoted = await creation.quoteReservation(cart(FIXED_KIT, dates));
        assert.ok(!quoted.ok, JSON.stringify(quoted));
        assert.equal(quoted.error, "errors.invalidData");
      }
    });

    test("a period the clock change turns around takes no promo code", async () => {
      for (const dates of SPRING_FORWARD) {
        const checked = await checkPromo(dates);
        assert.ok(!checked.ok, JSON.stringify(checked));
        assert.equal(checked.error, "errors.invalidData");
      }
    });

    test("a period the clock change turns around is not booked", async () => {
      for (const dates of SPRING_FORWARD) {
        const result = await book(dates);
        assert.ok(!result.ok, JSON.stringify(result));
        assert.equal(result.error, "errors.invalidData");
      }
      const written = await louezDb.db
        .select({ id: louezDb.reservationItems.id })
        .from(louezDb.reservationItems)
        .where(eq(louezDb.reservationItems.productId, FIXED_KIT));
      assert.deepEqual(written, []);
    });

    test("one line turned around refuses the whole cart", async () => {
      const { items, ...rest } = cart(BIKE, LOCAL);
      const quoted = await creation.quoteReservation({
        ...rest,
        items: [...items, ...cart(FIXED_KIT, SPRING_FORWARD[0]).items],
      });
      assert.ok(!quoted.ok, JSON.stringify(quoted));
      assert.equal(quoted.error, "errors.invalidData");
    });

    test("a period across the clock change that still ends after it starts is taken", async () => {
      const dates = { startDate: "2030-03-10T02:45:00", endDate: "2030-03-10T04:15:00" };
      const quoted = await creation.quoteReservation(cart(FIXED_KIT, dates));
      assert.ok(quoted.ok, JSON.stringify(quoted));
      assert.equal(quoted.quote.subtotal, 10);
      const checked = await checkPromo(dates);
      assert.ok(checked.ok, JSON.stringify(checked));
      const result = await book(dates);
      assert.ok(result.ok, JSON.stringify(result));

      const [written] = await louezDb.db
        .select()
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, result.reservationId));
      assert.equal(written?.startDate.toISOString(), "2030-03-10T10:45:00.000Z");
      assert.equal(written?.endDate.toISOString(), "2030-03-10T11:15:00.000Z");
    });
  },
);
