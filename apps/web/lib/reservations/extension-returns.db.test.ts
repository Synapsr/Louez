import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// An extension of an ongoing reservation part of whose items came back early
// (S7, docs/domain/reservation-invariants.md) asks the stock only for what is
// still out: what came back is not extended. A counted product and a tracked
// unit, each given back and booked by another reservation right after the
// end: the extension goes through, and is refused again once the return is
// undone.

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

const STORE = "store_returns_ext";
const DAY = 86_400_000;
const START = new Date("2030-06-01T09:00:00Z");
const END = new Date("2030-06-03T09:00:00Z");
const RETURNED_AT = new Date(START.getTime() + 3_600_000);

describe(
  "an extension of a reservation part of which came back (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let extension: typeof import("./extension-quote");
    let counter = 0;
    const nextId = (prefix: string) => `${prefix}_${++counter}`;

    before(async () => {
      database = await createTestDatabase("returns_extension");
      louezDb = await import("@louez/db");
      extension = await import("./extension-quote");
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner",
        name: "Returns",
        slug: "returns-extension",
        settings: {
          reservationMode: "request",
          currency: "EUR",
          advanceNoticeMinutes: 0,
          pendingBlocksAvailability: true,
        },
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    async function product(quantity: number, trackUnits: boolean) {
      const id = nextId("prd");
      await louezDb.db.insert(louezDb.products).values({
        id,
        storeId: STORE,
        name: "Chair",
        price: "10.00",
        pricingMode: "day",
        trackUnits,
        quantity,
      });
      return id;
    }

    /** A booking of one line, with the units it holds. */
    async function booking(
      productId: string,
      quantity: number,
      window: { start: Date; end: Date; status: "confirmed" | "ongoing" },
      unitIds: string[] = [],
    ) {
      const id = nextId("res");
      const itemId = nextId("itm");
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: "customer",
        number: id,
        status: window.status,
        startDate: window.start,
        endDate: window.end,
        subtotalAmount: "40.00",
        depositAmount: "0.00",
        totalAmount: "40.00",
        source: "manual",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId: id,
        productId,
        quantity,
        unitPrice: "20.00",
        depositPerUnit: "0.00",
        totalPrice: "40.00",
        productSnapshot: { name: "Chair", description: null, images: [] },
      });
      for (const unitId of unitIds) {
        await louezDb.db.insert(louezDb.reservationItemUnits).values({
          id: nextId("asg"),
          reservationItemId: itemId,
          productUnitId: unitId,
          identifierSnapshot: unitId,
        });
      }
      return { id, itemId };
    }

    /** A partial return of a line, standing: `quantity` units, the tracked ones named. */
    async function returned(
      line: { id: string; itemId: string },
      quantity: number,
      unitIds: string[] = [],
    ) {
      const returnId = nextId("ret");
      await louezDb.db.insert(louezDb.reservationItemReturns).values({
        id: returnId,
        storeId: STORE,
        reservationId: line.id,
        reservationItemId: line.itemId,
        actionKey: nextId("action"),
        quantity,
        returnedAt: RETURNED_AT,
      });
      for (const unitId of unitIds) {
        await louezDb.db.insert(louezDb.reservationItemReturnUnits).values({
          id: nextId("rtu"),
          returnId,
          productUnitId: unitId,
          identifierSnapshot: unitId,
        });
      }
      return returnId;
    }

    const undo = (returnId: string) =>
      louezDb.db
        .update(louezDb.reservationItemReturns)
        .set({ cancelledAt: new Date() })
        .where(eq(louezDb.reservationItemReturns.id, returnId));

    /** The extension's stock check a day further, as `quoteExtension` runs it. */
    const extend = (reservationId: string) =>
      extension.runExtensionQuote({ storeId: STORE, reservationId }, (tx, reservation) =>
        extension.checkExtensionInventory(tx, reservation, new Date(END.getTime() + DAY)),
      );

    const refused = (work: Promise<unknown>) =>
      assert.rejects(work, (error: unknown) => {
        assert.ok(error instanceof extension.ExtensionError);
        assert.equal(error.message, "unavailable");
        return true;
      });

    const afterTheEnd = { start: END, end: new Date(END.getTime() + 2 * DAY) };

    test("five chairs out, three back: the two still out extend next to three booked after", async () => {
      const chairs = await product(5, false);
      const rental = await booking(chairs, 5, { start: START, end: END, status: "ongoing" });
      await booking(chairs, 3, { ...afterTheEnd, status: "confirmed" });
      const back = await returned(rental, 3);

      await extend(rental.id);

      // Undone, the five are out again: two short for the extension.
      await undo(back);
      await refused(extend(rental.id));
    });

    test("the added day is charged on what is still out only, and on all once the return is undone", async () => {
      // The supplement is charged online: the store takes payments.
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: "acct_returns_ext", stripeChargesEnabled: true })
        .where(eq(louezDb.stores.id, STORE));
      // 10.00 a chair a day: five chairs for the two booked days, paid.
      const chairs = await product(5, false);
      const rental = { id: nextId("res"), itemId: nextId("itm") };
      await louezDb.db.insert(louezDb.reservations).values({
        id: rental.id,
        storeId: STORE,
        customerId: "customer",
        number: rental.id,
        status: "ongoing",
        startDate: START,
        endDate: END,
        subtotalAmount: "100.00",
        depositAmount: "0.00",
        totalAmount: "100.00",
        currency: "EUR",
        taxDisplayMode: "inclusive",
        source: "manual",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: rental.itemId,
        reservationId: rental.id,
        productId: chairs,
        quantity: 5,
        unitPrice: "20.00",
        depositPerUnit: "0.00",
        totalPrice: "100.00",
        taxExempt: false,
        productSnapshot: { name: "Chair", description: null, images: [] },
      });
      await louezDb.db.insert(louezDb.payments).values({
        id: nextId("pay"),
        reservationId: rental.id,
        amount: "100.00",
        type: "rental",
        method: "cash",
        status: "completed",
        currency: "EUR",
      });
      const back = await returned(rental, 3);

      const quote = () =>
        extension.runExtensionQuote(
          { storeId: STORE, reservationId: rental.id },
          (tx, reservation) =>
            extension.quoteExtension(tx, reservation, new Date(END.getTime() + DAY)),
        );
      // Two chairs still out, one more day: 20.00 more.
      const quoted = await quote();
      assert.equal(quoted.preview.mode, "automatic", JSON.stringify(quoted.preview));
      assert.equal(quoted.preview.mode === "automatic" && quoted.preview.supplement, 20);
      assert.equal(quoted.plan?.totalAmount, "120.00");
      assert.equal(quoted.plan?.subtotalAmount, "120.00");
      assert.deepEqual(
        quoted.plan?.items.map((item) => [item.id, item.totalPrice]),
        [[rental.itemId, "120.00"]],
      );

      // Undone, the five are out: the added day costs five chairs.
      await undo(back);
      const all = await quote();
      assert.equal(all.preview.mode === "automatic" && all.preview.supplement, 50);
      assert.equal(all.plan?.totalAmount, "150.00");
    });

    test("a tracked unit that came back is not checked again: another booking may hold it", async () => {
      const bikes = await product(2, true);
      const [first, second] = [nextId("unt"), nextId("unt")];
      await louezDb.db.insert(louezDb.productUnits).values([
        { id: first, productId: bikes, identifier: "B-1" },
        { id: second, productId: bikes, identifier: "B-2" },
      ]);
      const rental = await booking(bikes, 2, { start: START, end: END, status: "ongoing" }, [
        first,
        second,
      ]);
      // The bike given back is booked again right after the end.
      await booking(bikes, 1, { ...afterTheEnd, status: "confirmed" }, [first]);
      const back = await returned(rental, 1, [first]);

      await extend(rental.id);

      await undo(back);
      await refused(extend(rental.id));
    });
  },
);
