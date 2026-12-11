import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import {
  createTestDatabase,
  raceOnOpenTransaction,
  skipWithoutTestDatabase,
  waitForLockWaits,
  type TestDatabase,
} from "@louez/db/testing";

import type { ImageFolder } from "@/lib/uploads/image-references";

// The photo a checkout books with its product, against the deletion of that
// photo: the reservation keeps the photo its product holds under the
// checkout's locks, never one the product dropped while the checkout was
// prepared, and a delete asked while a checkout is booking waits for it
// (the checkout holds the store's row for share, the delete for update).

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    // The checkout modules import Next.js-only guards and the file storage SDK.
    if (specifier === "server-only" || specifier === "@/lib/storage/files") {
      return { url: "node:module", shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const STORE = "store_checkout_photo";
const START = "2030-06-01T09:00:00.000Z";
const END = "2030-06-03T09:00:00.000Z";
const PHOTO_KEY = `${STORE}/products/kayak.webp`;
const PHOTO = `/files/${PHOTO_KEY}`;
const FOLDER = { kind: "product", storeId: STORE } satisfies ImageFolder;

describe(
  "the photo a checkout books against its deletion (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let checkout: typeof import("./create-reservation");
    let references: typeof import("@/lib/uploads/image-references");
    let counter = 0;
    const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(6, "0")}`;

    before(async () => {
      database = await createTestDatabase("checkout_photo_snapshot");
      louezDb = await import("@louez/db");
      checkout = await import("./create-reservation");
      references = await import("@/lib/uploads/image-references");
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner",
        name: "Photos",
        slug: "checkout-photo",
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

    /** A product of the store showing the photo. */
    async function kayak() {
      const id = nextId("prd");
      await louezDb.db.insert(louezDb.products).values({
        id,
        storeId: STORE,
        name: "Kayak",
        price: "10.00",
        pricingMode: "day",
        quantity: 10,
        images: [PHOTO],
      });
      return id;
    }

    /** The online store's checkout of one product, by a new customer. */
    const book = (productId: string) => {
      const email = `${nextId("cus")}@photo.test`;
      return checkout.createReservation({
        source: "online",
        storeId: STORE,
        customer: { email, firstName: "Ada", lastName: "Lovelace" },
        items: [
          {
            productId,
            quantity: 1,
            startDate: START,
            endDate: END,
            unitPrice: 0,
            depositPerUnit: 0,
          },
        ],
        subtotalAmount: 0,
        depositAmount: 0,
        totalAmount: 0,
      });
    };

    const snapshotImagesOf = async (reservationId: string) =>
      (
        await louezDb.db
          .select({ productSnapshot: louezDb.reservationItems.productSnapshot })
          .from(louezDb.reservationItems)
          .where(eq(louezDb.reservationItems.reservationId, reservationId))
      ).map((row) => row.productSnapshot.images);

    test("a photo the product dropped while the checkout was prepared is not booked with it", async () => {
      const product = await kayak();

      // A product save holds the store's row and drops the photo; the checkout
      // read its catalog before it, and the photo may be deleted once it commits.
      const [result] = await raceOnOpenTransaction(
        database,
        async (holder) => {
          await holder.query("SELECT id FROM stores WHERE id = ? FOR UPDATE", [STORE]);
          await holder.query("UPDATE products SET images = ? WHERE id = ?", ["[]", product]);
        },
        [() => book(product)],
      );

      assert.ok(result?.ok, JSON.stringify(result));
      assert.deepEqual(await snapshotImagesOf(result.reservationId), [[]]);
      // Nothing uses the photo any more: its delete goes through.
      assert.equal(
        await references.deleteImageUnlessReferenced(PHOTO_KEY, FOLDER, async () => {}),
        true,
      );
    });

    test("a delete asked while a checkout books the photo waits for it, and keeps the photo", async () => {
      const product = await kayak();
      const holder = await database.connect();
      let removed = false;
      try {
        // The product's lock holds the checkout once it took the store's row.
        await holder.beginTransaction();
        await holder.query("SELECT id FROM products WHERE id = ? FOR UPDATE", [product]);
        const booking = book(product);
        await waitForLockWaits(holder, database.name, 1);
        const deletion = references.deleteImageUnlessReferenced(PHOTO_KEY, FOLDER, async () => {
          removed = true;
        });
        // The delete waits for the checkout's hold on the store's row.
        await waitForLockWaits(holder, database.name, 2);
        await holder.commit();

        const result = await booking;
        assert.ok(result.ok, JSON.stringify(result));
        assert.deepEqual(await snapshotImagesOf(result.reservationId), [[PHOTO]]);
        assert.equal(await deletion, false);
        assert.equal(removed, false);
      } finally {
        await holder.end();
      }
    });
  },
);
