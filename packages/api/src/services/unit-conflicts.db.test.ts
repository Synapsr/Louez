import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

process.env.NODE_ENV = "test";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A unit that came back damaged in a partial return goes into maintenance
// from its return (S7, docs/domain/reservation-invariants.md): its ongoing
// reservation no longer holds it, so the downtime is no conflict of that
// reservation, for the downtime's confirmation, the product page's flags and
// the inbox, whatever the turnover buffer. A unit still out conflicts as
// before, and so does the unit again once its return is undone.

const STORE = "uc_store_00000000001";
const HOUR = 3_600_000;
const START = new Date("2031-06-10T09:00:00.000Z");
const END = new Date("2031-06-14T09:00:00.000Z");
const RETURNED_AT = new Date(START.getTime() + 24 * HOUR);

describe(
  "unit conflicts of a partial return (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orm: typeof import("drizzle-orm");
    let unitConflicts: typeof import("./unit-conflicts");
    let counter = 0;
    /** A 21-character id, as the columns hold them. */
    const nextId = (prefix: string) =>
      `${prefix}_${String(++counter).padStart(20 - prefix.length, "0")}`;

    before(async () => {
      database = await createTestDatabase("api_unit_conflicts_returns");
      louezDb = await import("@louez/db");
      orm = await import("drizzle-orm");
      unitConflicts = await import("./unit-conflicts");
      await louezDb.db
        .insert(louezDb.stores)
        .values({ id: STORE, userId: "uc_owner", name: "Returns", slug: "uc-returns" });
      await louezDb.db.insert(louezDb.customers).values({
        id: "uc_customer_00000001",
        storeId: STORE,
        email: "renter@uc.test",
        firstName: "Renter",
        lastName: "Test",
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /**
     * An ongoing reservation of two tracked bikes, both assigned; the first one
     * came back damaged at `RETURNED_AT`, into a repair open from then.
     */
    async function seed() {
      const productId = nextId("uc_prd");
      await louezDb.db.insert(louezDb.products).values({
        id: productId,
        storeId: STORE,
        name: "Bike",
        price: "10.00",
        pricingMode: "day",
        trackUnits: true,
        quantity: 2,
      });
      const [back, out] = [nextId("uc_unt"), nextId("uc_unt")];
      await louezDb.db.insert(louezDb.productUnits).values([
        { id: back, productId, identifier: "B-1" },
        { id: out, productId, identifier: "B-2" },
      ]);
      const reservationId = nextId("uc_res");
      const itemId = nextId("uc_itm");
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: STORE,
        customerId: "uc_customer_00000001",
        number: reservationId,
        status: "ongoing",
        startDate: START,
        endDate: END,
        subtotalAmount: "80.00",
        depositAmount: "0.00",
        totalAmount: "80.00",
        source: "manual",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId,
        productId,
        quantity: 2,
        unitPrice: "10.00",
        depositPerUnit: "0.00",
        totalPrice: "80.00",
        productSnapshot: { name: "Bike", description: null, images: [] },
      });
      await louezDb.db.insert(louezDb.reservationItemUnits).values([
        {
          id: nextId("uc_asg"),
          reservationItemId: itemId,
          productUnitId: back,
          identifierSnapshot: "B-1",
        },
        {
          id: nextId("uc_asg"),
          reservationItemId: itemId,
          productUnitId: out,
          identifierSnapshot: "B-2",
        },
      ]);
      const downtimeId = nextId("uc_dwn");
      await louezDb.db.insert(louezDb.productUnitDowntimes).values({
        id: downtimeId,
        productUnitId: back,
        storeId: STORE,
        reason: "repair",
        startsAt: RETURNED_AT,
        endsAt: null,
      });
      const returnId = nextId("uc_ret");
      await louezDb.db.insert(louezDb.reservationItemReturns).values({
        id: returnId,
        storeId: STORE,
        reservationId,
        reservationItemId: itemId,
        actionKey: nextId("uc_act"),
        quantity: 1,
        returnedAt: RETURNED_AT,
      });
      await louezDb.db.insert(louezDb.reservationItemReturnUnits).values({
        id: nextId("uc_rtu"),
        returnId,
        productUnitId: back,
        identifierSnapshot: "B-1",
        downtimeId,
      });
      return { reservationId, back, out, returnId };
    }

    const repairWindow = (unitId: string) => ({
      unitId,
      window: { start: RETURNED_AT, end: null },
      cause: { kind: "downtime" as const, changedAt: RETURNED_AT },
    });

    test("the repair a return opened is no conflict of its reservation, whatever the buffer", async () => {
      const { back } = await seed();
      for (const turnoverBufferMinutes of [0, 120]) {
        const options = { storeId: STORE, turnoverBufferMinutes };
        assert.deepEqual(
          await unitConflicts.getUnitConflicts(back, { start: RETURNED_AT, end: null }, options),
          [],
          `the downtime's confirmation, with a ${turnoverBufferMinutes}-minute buffer`,
        );
        assert.deepEqual(
          await unitConflicts.findConflictingAssignments([repairWindow(back)], options),
          [],
          `the product page and the inbox, with a ${turnoverBufferMinutes}-minute buffer`,
        );
      }
    });

    test("a window before the return still conflicts: the unit was out then", async () => {
      const { back, reservationId } = await seed();
      const earlier = { start: new Date(START.getTime() + 2 * HOUR), end: RETURNED_AT };
      const conflicts = await unitConflicts.getUnitConflicts(back, earlier, { storeId: STORE });
      assert.deepEqual(
        conflicts.map((conflict) => conflict.reservationId),
        [reservationId],
      );
    });

    test("a unit still out conflicts as before, and the returned one again once its return is undone", async () => {
      const { back, out, reservationId, returnId } = await seed();
      const options = { storeId: STORE, turnoverBufferMinutes: 0 };
      const conflictOf = (unitId: string) =>
        unitConflicts
          .getUnitConflicts(unitId, { start: RETURNED_AT, end: null }, options)
          .then((conflicts) => conflicts.map((conflict) => conflict.reservationId));

      assert.deepEqual(await conflictOf(out), [reservationId]);

      await louezDb.db
        .update(louezDb.reservationItemReturns)
        .set({ cancelledAt: new Date(RETURNED_AT.getTime() + HOUR) })
        .where(orm.eq(louezDb.reservationItemReturns.id, returnId));
      assert.deepEqual(await conflictOf(back), [reservationId]);
      const flagged = await unitConflicts.findConflictingAssignments([repairWindow(back)], options);
      assert.deepEqual(
        flagged.map((assignment) => assignment.reservationId),
        [reservationId],
      );
    });
  },
);
