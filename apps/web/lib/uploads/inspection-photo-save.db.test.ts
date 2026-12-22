import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import {
  createTestDatabase,
  skipWithoutTestDatabase,
  waitForLockWaits,
  type TestDatabase,
} from "@louez/db/testing";

// A photo's file against the inspection that saves it, on a migrated database:
// a file's delete asked while an inspection saves it waits for the save (the
// save holds the store's row for share, the delete for update), then keeps the
// file.

const STORE = "idp_store_a_00000001";
const USER = "idp_user_a_000000001";
const CUSTOMER = "idp_customer_a_00001";

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    return specifier === "server-only"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context);
  },
});

describe(
  "an inspection's photo against its file's delete (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let inspectionsService: typeof import("@louez/api/services/inspections");
    let references: typeof import("./image-references");

    before(async () => {
      database = await createTestDatabase("inspection_photo_files");
      louezDb = await import("@louez/db");
      references = await import("./image-references");
      // packages/api is ES modules: it needs the CommonJS packages' names by
      // hand. Loaded last, as the mocks change how later modules load.
      await import("@louez/mcp/testing/cjs-named-exports");
      inspectionsService = await import("@louez/api/services/inspections");

      await louezDb.db.insert(louezDb.users).values({ id: USER, email: "owner@idp.test" });
      await louezDb.db
        .insert(louezDb.stores)
        .values({ id: STORE, userId: USER, name: "Inspections", slug: "idp-store" });
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "ada@idp.test",
        firstName: "Ada",
        lastName: "Lovelace",
      });
      // A reservation with a line to inspect.
      await louezDb.db.insert(louezDb.products).values({
        id: "idp_product_000000001",
        storeId: STORE,
        name: "Kayak",
        price: "10.00",
        pricingMode: "day",
      });
      await louezDb.db.insert(louezDb.reservations).values({
        id: "idp_reservation_00002",
        storeId: STORE,
        customerId: CUSTOMER,
        number: "idp-2",
        status: "confirmed",
        startDate: new Date("2031-06-10T09:00:00.000Z"),
        endDate: new Date("2031-06-12T09:00:00.000Z"),
        subtotalAmount: "10.00",
        depositAmount: "0.00",
        totalAmount: "10.00",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: "idp_res_item_00000002",
        reservationId: "idp_reservation_00002",
        productId: "idp_product_000000001",
        quantity: 1,
        unitPrice: "10.00",
        depositPerUnit: "0.00",
        totalPrice: "10.00",
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    test("a delete asked while an inspection saves the photo waits for the save, and keeps the file", async () => {
      const key = `${STORE}/inspections/deck.webp`;
      const holder = await database.connect();
      let removed = false;
      try {
        // The reservation's lock holds the save once it took the store's row.
        await holder.beginTransaction();
        await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [
          "idp_reservation_00002",
        ]);
        const saving = inspectionsService.createInspection(
          {
            userId: USER,
            store: { id: STORE, name: "Inspections", slug: "idp-store", ownerUserId: USER },
            ports: {
              afterCommit: () => {},
              dispatchEffects: () => {},
              storage: { url: async (photoKey) => `/files/${photoKey}` },
            },
          },
          {
            reservationId: "idp_reservation_00002",
            type: "departure",
            items: [
              {
                reservationItemId: "idp_res_item_00000002",
                overallCondition: "good",
                fieldValues: [],
                photos: [{ key: "deck.webp" }],
              },
            ],
          },
        );
        await waitForLockWaits(holder, database.name, 1);
        const deletion = references.deleteImageUnlessReferenced(
          key,
          { kind: "inspection", storeId: STORE },
          async () => {
            removed = true;
          },
        );
        // The delete waits for the save's hold on the store's row.
        await waitForLockWaits(holder, database.name, 2);
        await holder.commit();

        const { inspectionId } = await saving;
        assert.ok(inspectionId);
        assert.equal(await deletion, false);
        assert.equal(removed, false);
      } finally {
        await holder.end();
      }
    });
  },
);
