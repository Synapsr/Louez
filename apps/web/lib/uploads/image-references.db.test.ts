import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import {
  createTestDatabase,
  raceOnOpenTransaction,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";

import type { ImageFolder } from "./image-references";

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

// Which records keep an image from being deleted, for each kind of image, on
// a migrated database: every column that holds one, read for the folder's
// owner only, with the image named by an absolute bucket URL or by a
// `/files/…` path (a bucket served by the app), encoded or not. The check
// and the delete hold the owner's row: a write that adds a use of the image
// meanwhile is waited for and seen, and a failure of the database deletes
// nothing.

const STORE = "irf_store_a_00000001";
const OTHER_STORE = "irf_store_b_00000001";
const USER = "irf_user_a_000000001";
const OTHER_USER = "irf_user_b_000000001";
const CUSTOMER = "irf_customer_a_00001";
const OTHER_CUSTOMER = "irf_customer_b_00001";
const BUCKET = "https://assets.example.test/louez";

/** The image's URL in a public bucket. */
const bucketUrl = (key: string) => `${BUCKET}/${key}`;
/** The image's URL when the app serves the bucket under /files. */
const filesUrl = (key: string) => `/files/${key}`;

const storeFolder = (kind: Exclude<ImageFolder["kind"], "avatar">, storeId = STORE) =>
  ({ kind, storeId }) satisfies ImageFolder;

describe("images still used by a record (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let deleteImageUnlessReferenced: typeof import("./image-references").deleteImageUnlessReferenced;

  before(async () => {
    database = await createTestDatabase("image_references");
    louezDb = await import("@louez/db");
    ({ deleteImageUnlessReferenced } = await import("./image-references"));

    await louezDb.db.insert(louezDb.users).values([
      { id: USER, email: "a@irf.test", image: bucketUrl(`users/${USER}/me.webp`) },
      { id: OTHER_USER, email: "b@irf.test", image: filesUrl(`users/${OTHER_USER}/you.webp`) },
    ]);
    await louezDb.db.insert(louezDb.stores).values([
      {
        id: STORE,
        userId: USER,
        name: "A",
        slug: "irf-a",
        logoUrl: bucketUrl(`${STORE}/logo/logo.png`),
        darkLogoUrl: filesUrl(`${STORE}/logo/dark.png`),
        faviconUrl: bucketUrl(`${STORE}/logo/favicon.png`),
        theme: {
          mode: "light",
          primaryColor: "#0066FF",
          heroImages: [
            bucketUrl(`${STORE}/logo/hero-1.webp`),
            filesUrl(`${STORE}/logo/hero-2.webp`),
            filesUrl(`${STORE}/logo/hero%2D3.webp`),
          ],
          shareImageUrl: filesUrl(`${STORE}/logo/share.webp`),
        },
      },
      {
        id: OTHER_STORE,
        userId: OTHER_USER,
        name: "B",
        slug: "irf-b",
        logoUrl: bucketUrl(`${OTHER_STORE}/logo/theirs.png`),
      },
    ]);

    await louezDb.db.insert(louezDb.products).values([
      {
        id: "irf_product_a_000001",
        storeId: STORE,
        name: "Kayak",
        price: "10.00",
        pricingMode: "day",
        images: [bucketUrl(`${STORE}/products/kayak-bg.webp`)],
        imageHistory: [
          {
            id: "history-1",
            versions: [
              { id: "v1", url: bucketUrl(`${STORE}/products/kayak.jpg`), kind: "original" },
              {
                id: "v2",
                url: bucketUrl(`${STORE}/products/kayak-bg.webp`),
                kind: "background-removed",
              },
            ],
          },
        ],
      },
      {
        id: "irf_product_b_000001",
        storeId: STORE,
        name: "Paddle",
        price: "5.00",
        pricingMode: "day",
        images: [filesUrl(`${STORE}/products/paddle.png`)],
      },
      {
        id: "irf_product_c_000001",
        storeId: OTHER_STORE,
        name: "Their kayak",
        price: "10.00",
        pricingMode: "day",
        images: [bucketUrl(`${OTHER_STORE}/products/theirs.png`)],
      },
      // Photos stored by an encoded URL, as another client may write it.
      {
        id: "irf_product_d_000001",
        storeId: STORE,
        name: "Canoe",
        price: "10.00",
        pricingMode: "day",
        images: [bucketUrl(`${STORE}/products/enc%2Dphoto.webp`)],
        imageHistory: [
          {
            id: "history-2",
            versions: [
              { id: "v3", url: filesUrl(`${STORE}/products/%65nc-v1.webp`), kind: "original" },
              {
                id: "v4",
                url: bucketUrl(`${STORE}/products/enc%2Dphoto.webp`),
                kind: "ai-enhanced",
              },
            ],
          },
        ],
      },
      // One photo, encoded on a product and plain on another.
      {
        id: "irf_product_e_000001",
        storeId: STORE,
        name: "Raft",
        price: "10.00",
        pricingMode: "day",
        images: [filesUrl(`${STORE}/products/m%69x.webp`)],
      },
      {
        id: "irf_product_f_000001",
        storeId: STORE,
        name: "Raft (copy)",
        price: "10.00",
        pricingMode: "day",
        images: [bucketUrl(`${STORE}/products/mix.webp`)],
      },
    ]);
    await louezDb.db.insert(louezDb.productUnits).values([
      {
        id: "irf_unit_b_000000001",
        productId: "irf_product_b_000001",
        identifier: "P-1",
        images: [
          filesUrl(`${STORE}/products/scratch.jpg`),
          bucketUrl(`${STORE}/products/dent.jpg`),
          filesUrl(`${STORE}/products/unit%5Fenc.jpg`),
        ],
      },
      {
        id: "irf_unit_c_000000001",
        productId: "irf_product_c_000001",
        identifier: "T-1",
        images: [bucketUrl(`${OTHER_STORE}/products/their-unit.jpg`)],
      },
    ]);

    // Past reservations keep the photo of the product they booked.
    await louezDb.db.insert(louezDb.customers).values([
      { id: CUSTOMER, storeId: STORE, email: "ada@irf.test", firstName: "Ada", lastName: "L" },
      {
        id: OTHER_CUSTOMER,
        storeId: OTHER_STORE,
        email: "bo@irf.test",
        firstName: "Bo",
        lastName: "B",
      },
    ]);
    const reservation = (id: string, storeId: string, customerId: string) => ({
      id,
      storeId,
      customerId,
      number: id,
      status: "completed" as const,
      startDate: new Date("2030-05-10T09:00:00.000Z"),
      endDate: new Date("2030-05-12T09:00:00.000Z"),
      subtotalAmount: "10.00",
      depositAmount: "0.00",
      totalAmount: "10.00",
    });
    await louezDb.db
      .insert(louezDb.reservations)
      .values([
        reservation("irf_reservation_a_01", STORE, CUSTOMER),
        reservation("irf_reservation_b_01", OTHER_STORE, OTHER_CUSTOMER),
      ]);
    const line = (id: string, reservationId: string, images: string[]) => ({
      id,
      reservationId,
      productId: "irf_product_gone_001",
      quantity: 1,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: "10.00",
      productSnapshot: { name: "Old kayak", description: null, images },
    });
    await louezDb.db
      .insert(louezDb.reservationItems)
      .values([
        line("irf_res_item_a_00001", "irf_reservation_a_01", [
          bucketUrl(`${STORE}/products/booked.jpg`),
        ]),
        line("irf_res_item_b_00001", "irf_reservation_b_01", [
          filesUrl(`${STORE}/products/elsewhere.jpg`),
        ]),
      ]);

    await louezDb.db.insert(louezDb.categories).values([
      {
        id: "irf_category_a_00001",
        storeId: STORE,
        name: "Water",
        imageUrl: bucketUrl(`${STORE}/categories/water.webp`),
      },
      {
        id: "irf_category_a_00002",
        storeId: STORE,
        name: "Land",
        imageUrl: filesUrl(`${STORE}/categories/land.webp`),
      },
      {
        id: "irf_category_a_00003",
        storeId: STORE,
        name: "Air",
        imageUrl: bucketUrl(`${STORE}/categories/%61ir.webp`),
      },
      {
        id: "irf_category_b_00001",
        storeId: OTHER_STORE,
        name: "Theirs",
        imageUrl: bucketUrl(`${OTHER_STORE}/categories/theirs.webp`),
      },
    ]);

    await louezDb.db.insert(louezDb.inspections).values([
      {
        id: "irf_inspection_a_001",
        storeId: STORE,
        reservationId: "irf_reservation_a_01",
        type: "departure",
      },
      {
        id: "irf_inspection_b_001",
        storeId: OTHER_STORE,
        reservationId: "irf_reservation_b_01",
        type: "departure",
      },
    ]);
    await louezDb.db.insert(louezDb.inspectionItems).values([
      {
        id: "irf_inspect_item_a01",
        inspectionId: "irf_inspection_a_001",
        reservationItemId: "irf_res_item_a_00001",
        productSnapshot: { name: "Kayak" },
      },
      {
        id: "irf_inspect_item_b01",
        inspectionId: "irf_inspection_b_001",
        reservationItemId: "irf_res_item_b_00001",
        productSnapshot: { name: "Their kayak" },
      },
    ]);
    await louezDb.db.insert(louezDb.inspectionPhotos).values([
      {
        id: "irf_photo_a_00000001",
        inspectionItemId: "irf_inspect_item_a01",
        photoKey: `${STORE}/inspections/hull.webp`,
        photoUrl: bucketUrl(`${STORE}/inspections/hull.webp`),
        thumbnailKey: `${STORE}/inspections/hull-thumb.webp`,
        thumbnailUrl: bucketUrl(`${STORE}/inspections/hull-thumb.webp`),
      },
      {
        id: "irf_photo_b_00000001",
        inspectionItemId: "irf_inspect_item_b01",
        photoKey: `${OTHER_STORE}/inspections/theirs.webp`,
        photoUrl: filesUrl(`${OTHER_STORE}/inspections/theirs.webp`),
      },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** Whether a delete of `key` keeps the image: a record of the folder's owner uses it. */
  const kept = async (key: string, folder: ImageFolder) => {
    let removed = false;
    const deleted = await deleteImageUnlessReferenced(key, folder, async () => {
      removed = true;
    });
    assert.equal(deleted, removed, key);
    return !deleted;
  };

  test("a product photo is used while a product, a unit or a reservation of the store holds it", async () => {
    const folder = storeFolder("product");
    // The photo in use, by its bucket URL and by its /files path.
    assert.equal(await kept(`${STORE}/products/kayak-bg.webp`, folder), true);
    assert.equal(await kept(`${STORE}/products/paddle.png`, folder), true);
    // A version kept in the photo's history only.
    assert.equal(await kept(`${STORE}/products/kayak.jpg`, folder), true);
    // A unit's photos.
    assert.equal(await kept(`${STORE}/products/scratch.jpg`, folder), true);
    assert.equal(await kept(`${STORE}/products/dent.jpg`, folder), true);
    // The photo a past reservation was booked with, its product gone since.
    assert.equal(await kept(`${STORE}/products/booked.jpg`, folder), true);

    // A file no record names, nor one whose name merely contains another's.
    assert.equal(await kept(`${STORE}/products/gone.webp`, folder), false);
    assert.equal(await kept(`${STORE}/products/ayak.jpg`, folder), false);
    assert.equal(await kept(`${STORE}/products/bg.webp`, folder), false);
  });

  test("a photo stored by an encoded URL is the photo of its decoded name", async () => {
    const folder = storeFolder("product");
    assert.equal(await kept(`${STORE}/products/enc-photo.webp`, folder), true);
    assert.equal(await kept(`${STORE}/products/enc-v1.webp`, folder), true);
    assert.equal(await kept(`${STORE}/products/unit_enc.jpg`, folder), true);
    assert.equal(await kept(`${STORE}/products/mix.webp`, folder), true);
    assert.equal(await kept(`${STORE}/categories/air.webp`, storeFolder("category")), true);
    assert.equal(await kept(`${STORE}/logo/hero-3.webp`, storeFolder("hero")), true);
  });

  test("only the folder owner's records count", async () => {
    const folder = storeFolder("product");
    assert.equal(await kept(`${STORE}/products/theirs.png`, folder), false);
    assert.equal(await kept(`${STORE}/products/their-unit.jpg`, folder), false);
    // Another store's reservation naming one of this store's photos.
    assert.equal(await kept(`${STORE}/products/elsewhere.jpg`, folder), false);
    assert.equal(
      await kept(`${OTHER_STORE}/products/theirs.png`, storeFolder("product", OTHER_STORE)),
      true,
    );
    // Another kind's records: a category image is no product photo.
    assert.equal(await kept(`${STORE}/products/water.webp`, folder), false);
  });

  test("a category image is used while a category of the store holds it", async () => {
    const folder = storeFolder("category");
    assert.equal(await kept(`${STORE}/categories/water.webp`, folder), true);
    assert.equal(await kept(`${STORE}/categories/land.webp`, folder), true);
    assert.equal(await kept(`${STORE}/categories/theirs.webp`, folder), false);
    assert.equal(await kept(`${STORE}/categories/gone.webp`, folder), false);
  });

  test("logos and banner photos are used by any of the store's branding fields", async () => {
    for (const kind of ["logo", "hero"] as const) {
      const folder = storeFolder(kind);
      for (const name of [
        "logo.png",
        "dark.png",
        "favicon.png",
        "hero-1.webp",
        "hero-2.webp",
        "share.webp",
      ]) {
        assert.equal(await kept(`${STORE}/logo/${name}`, folder), true, name);
      }
      assert.equal(await kept(`${STORE}/logo/theirs.png`, folder), false);
      assert.equal(await kept(`${STORE}/logo/old.png`, folder), false);
    }
  });

  test("an inspection photo is used while an inspection of the store holds it", async () => {
    const folder = storeFolder("inspection");
    assert.equal(await kept(`${STORE}/inspections/hull.webp`, folder), true);
    assert.equal(await kept(`${STORE}/inspections/hull-thumb.webp`, folder), true);
    assert.equal(await kept(`${STORE}/inspections/theirs.webp`, folder), false);
    assert.equal(await kept(`${STORE}/inspections/gone.webp`, folder), false);
  });

  test("an avatar is used while its user's profile holds it", async () => {
    const mine = { kind: "avatar", userId: USER } satisfies ImageFolder;
    const theirs = { kind: "avatar", userId: OTHER_USER } satisfies ImageFolder;
    assert.equal(await kept(`users/${USER}/me.webp`, mine), true);
    assert.equal(await kept(`users/${USER}/old.webp`, mine), false);
    assert.equal(await kept(`users/${OTHER_USER}/you.webp`, theirs), true);
    assert.equal(await kept(`users/${USER}/you.webp`, mine), false);
  });

  test("a product save that adds the photo while the delete is asked is waited for, and keeps it", async () => {
    const key = `${STORE}/products/racing.webp`;
    let removed = false;
    // The save holds the store's row, as product writes do, and puts the
    // photo on a product; it commits only once the delete waits for it.
    const [deleted] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM stores WHERE id = ? FOR UPDATE", [STORE]);
        await holder.query("UPDATE products SET images = ? WHERE id = ?", [
          JSON.stringify([filesUrl(key)]),
          "irf_product_b_000001",
        ]);
      },
      [
        () =>
          deleteImageUnlessReferenced(key, storeFolder("product"), async () => {
            removed = true;
          }),
      ],
    );
    assert.equal(deleted, false);
    assert.equal(removed, false);
  });

  test("a duplication that copies the photo while the delete is asked is waited for, and keeps it", async () => {
    const key = `${STORE}/products/copied.webp`;
    let removed = false;
    const [deleted] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM stores WHERE id = ? FOR UPDATE", [STORE]);
        await holder.query(
          "INSERT INTO products (id, store_id, name, price, pricing_mode, images) VALUES (?, ?, ?, ?, ?, ?)",
          [
            "irf_product_copy_001",
            STORE,
            "Kayak (copy)",
            "10.00",
            "day",
            JSON.stringify([bucketUrl(key)]),
          ],
        );
      },
      [
        () =>
          deleteImageUnlessReferenced(key, storeFolder("product"), async () => {
            removed = true;
          }),
      ],
    );
    assert.equal(deleted, false);
    assert.equal(removed, false);
  });

  test("a profile save that sets the avatar while the delete is asked is waited for, and keeps it", async () => {
    const key = `users/${OTHER_USER}/new.webp`;
    let removed = false;
    const [deleted] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("UPDATE users SET image = ? WHERE id = ?", [filesUrl(key), OTHER_USER]);
      },
      [
        () =>
          deleteImageUnlessReferenced(key, { kind: "avatar", userId: OTHER_USER }, async () => {
            removed = true;
          }),
      ],
    );
    assert.equal(deleted, false);
    assert.equal(removed, false);
  });

  test("a database that fails the check deletes nothing", async () => {
    const connection = await database.connect();
    let removed = false;
    try {
      await connection.query("RENAME TABLE reservation_items TO reservation_items_away");
      await assert.rejects(
        deleteImageUnlessReferenced(
          `${STORE}/products/gone.webp`,
          storeFolder("product"),
          async () => {
            removed = true;
          },
        ),
      );
      assert.equal(removed, false);
    } finally {
      await connection.query("RENAME TABLE reservation_items_away TO reservation_items");
      await connection.end();
    }
  });
});
