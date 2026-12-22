import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import type { StoreSettings } from "@louez/types";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// The customer record edited from the dashboard: a native field the store
// requires (the birth date) changed clears the "Prepared" mark of the
// customer's reservations before pickup, in the edit's own transaction, and
// the history says why; an optional one leaves it.

const STORE = "store_customer_prep";
const profileField = {
  collectMode: "never" as const,
  targetMode: "all" as const,
  targets: [],
  customerEditable: false,
};

describe(
  "a required native field edited on the customer record (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let customersService: typeof import("./customers");
    let settings: StoreSettings;
    let counter = 0;
    const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(6, "0")}`;

    before(async () => {
      database = await createTestDatabase("customer_preparation");
      louezDb = await import("@louez/db");
      customersService = await import("./customers");
      settings = {
        reservationMode: "request" as const,
        currency: "EUR",
        advanceNoticeMinutes: 0,
        reservationPreparationEnabled: true,
        customerProfile: {
          birthDate: { ...profileField, visibility: "required" as const },
          acquisitionSource: { ...profileField, visibility: "optional" as const },
          socialLinks: { ...profileField, visibility: "hidden" as const },
        },
      };
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner",
        name: "Preparation",
        slug: "customer-preparation",
        settings,
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    let customer = "";
    let reservation = "";
    beforeEach(async () => {
      customer = nextId("cus");
      reservation = nextId("res");
      await louezDb.db.insert(louezDb.customers).values({
        id: customer,
        storeId: STORE,
        email: `${customer}@prep.test`,
        firstName: "Ada",
        lastName: "Lovelace",
        birthDate: "1990-04-12",
      });
      // A fixture, so it may start in any status: confirmed, and marked prepared.
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservation,
        storeId: STORE,
        customerId: customer,
        number: reservation,
        status: "confirmed",
        startDate: new Date("2030-06-01T09:00:00Z"),
        endDate: new Date("2030-06-03T09:00:00Z"),
        subtotalAmount: "20.00",
        depositAmount: "0.00",
        totalAmount: "20.00",
        preparedAt: new Date("2030-05-31T08:00:00Z"),
        preparedBy: "owner",
      });
    });

    const stateOf = async () => {
      const [row] = await louezDb.db
        .select({
          preparedAt: louezDb.reservations.preparedAt,
          detailsRevision: louezDb.reservations.detailsRevision,
        })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, reservation));
      const cleared = await louezDb.db
        .select({ metadata: louezDb.reservationActivity.metadata })
        .from(louezDb.reservationActivity)
        .where(eq(louezDb.reservationActivity.reservationId, reservation));
      return { ...row, history: cleared.map((entry) => entry.metadata) };
    };

    // The whole record, as the customer form sends it.
    const recordWith = (changes: { birthDate: string; acquisitionSource?: "word_of_mouth" }) => ({
      customerType: "individual" as const,
      email: `${customer}@prep.test`,
      firstName: "Ada",
      lastName: "Lovelace",
      ...changes,
    });

    const update = (record: ReturnType<typeof recordWith>) =>
      customersService.updateCustomer({ id: STORE, settings }, customer, record);

    test("a new birth date clears the mark and counts the change", async () => {
      await update(recordWith({ birthDate: "1991-02-03" }));
      const state = await stateOf();
      assert.equal(state.preparedAt, null);
      assert.equal(state.detailsRevision, 1);
      assert.deepEqual(state.history, [{ reason: "details_changed" }]);
    });

    test("the same birth date, or an optional field, keeps the mark", async () => {
      await update(recordWith({ birthDate: "1990-04-12", acquisitionSource: "word_of_mouth" }));
      const state = await stateOf();
      assert.notEqual(state.preparedAt, null);
      assert.equal(state.detailsRevision, 0);
      assert.deepEqual(state.history, []);
    });
  },
);
