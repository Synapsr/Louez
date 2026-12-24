import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// An extension prices the reservation again with the pickup day billed as the
// reservation froze it, whatever the store's rule says today: the supplement
// is the days added, nothing else.

// The checkout modules import Next.js-only guards and the file storage SDK.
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

const STORE = "store_ext_evening";
// Friday 17:00 to Sunday 18:00, Paris: Saturday and Sunday billed, 40.00.
const FRIDAY_EVENING = new Date("2030-07-05T15:00:00.000Z");
const SUNDAY_EVENING = new Date("2030-07-07T16:00:00.000Z");
const MONDAY_EVENING = new Date("2030-07-08T16:00:00.000Z");

describe(
  "an extension of an evening pickup (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let extension: typeof import("./extension-quote");
    let types: typeof import("./extension.types");

    before(async () => {
      database = await createTestDatabase("extension_pickup_day_unbilled");
      louezDb = await import("@louez/db");
      extension = await import("./extension-quote");
      types = await import("./extension.types");
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner",
        name: "Extension evening",
        slug: "extension-evening",
        // A supplement is charged online: the store takes payments.
        stripeAccountId: "acct_extension_evening",
        stripeChargesEnabled: true,
        // The rule was on when the reservation was booked; the store has turned it off since.
        settings: {
          reservationMode: "request",
          currency: "EUR",
          timezone: "Europe/Paris",
          advanceNoticeMinutes: 0,
          pendingBlocksAvailability: true,
          pickupDayUnbilled: { enabled: false, cutoffTime: "16:00" },
        },
      });
      await louezDb.db.insert(louezDb.products).values({
        id: "ext_prd_kayak",
        storeId: STORE,
        name: "Kayak",
        price: "20.00",
        pricingMode: "day",
        quantity: 5,
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /** A paid rental from Friday evening, its pickup day unbilled. */
    async function book(
      name: string,
      { end, total, pricingTimezone }: { end: Date; total: string; pricingTimezone?: string },
    ) {
      const reservationId = `ext_res_${name}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: STORE,
        customerId: "customer",
        number: reservationId,
        status: "confirmed",
        startDate: FRIDAY_EVENING,
        endDate: end,
        pickupDayUnbilled: true,
        pricingTimezone,
        subtotalAmount: total,
        depositAmount: "0.00",
        totalAmount: total,
        currency: "EUR",
        source: "online",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: `ext_itm_${name}`,
        reservationId,
        productId: "ext_prd_kayak",
        quantity: 1,
        unitPrice: total,
        depositPerUnit: "0.00",
        totalPrice: total,
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
      await louezDb.db.insert(louezDb.payments).values({
        id: `ext_pay_${name}`,
        reservationId,
        amount: total,
        type: "rental",
        method: "cash",
        status: "completed",
        currency: "EUR",
      });
      return reservationId;
    }

    test("keeps the pickup day unbilled and charges the added Monday alone", async () => {
      const reservationId = await book("evening", { end: SUNDAY_EVENING, total: "40.00" });

      const quoted = await extension.runExtensionQuote(
        { storeId: STORE, reservationId },
        (tx, reservation) => extension.quoteExtension(tx, reservation, MONDAY_EVENING),
      );

      // The booked 40.00 reprices as booked, so the extension is automatic.
      assert.ok(quoted.plan, JSON.stringify(quoted.preview));
      assert.ok(quoted.preview.mode === "automatic");
      assert.equal(quoted.preview.supplement, 20);
      const plan = types.extensionAttemptSchema.shape.plan.parse(quoted.plan);
      assert.equal(plan.totalAmount, "60.00");
      assert.deepEqual(
        plan.items.map((item) => item.totalPrice),
        ["60.00"],
      );
    });

    test("after the store changed its time zone, charges the added day alone", async () => {
      // To Monday 08:00 in Paris: three days. In Los Angeles, Sunday 23:00: two.
      const mondayMorning = new Date("2030-07-08T06:00:00.000Z");
      const tuesdayMorning = new Date("2030-07-09T06:00:00.000Z");
      const reservationId = await book("zone", {
        end: mondayMorning,
        total: "60.00",
        pricingTimezone: "Europe/Paris",
      });
      const [store] = await louezDb.db
        .select({ settings: louezDb.stores.settings })
        .from(louezDb.stores)
        .where(eq(louezDb.stores.id, STORE));
      assert.ok(store?.settings);
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: { ...store.settings, country: "US", timezone: "America/Los_Angeles" } })
        .where(eq(louezDb.stores.id, STORE));

      const quoted = await extension.runExtensionQuote(
        { storeId: STORE, reservationId },
        (tx, reservation) => extension.quoteExtension(tx, reservation, tuesdayMorning),
      );

      assert.ok(quoted.preview.mode === "automatic", JSON.stringify(quoted.preview));
      assert.equal(quoted.preview.supplement, 20);
    });
  },
);
