import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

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
// `/files/…` path (a bucket served by the app).

const STORE = "irf_store_a_00000001";
const OTHER_STORE = "irf_store_b_00000001";
const USER = "irf_user_a_000000001";
const OTHER_USER = "irf_user_b_000000001";
const BUCKET = "https://assets.example.test/louez";

/** The image's URL in a public bucket. */
const bucketUrl = (key: string) => `${BUCKET}/${key}`;
/** The image's URL when the app serves the bucket under /files. */
const filesUrl = (key: string) => `/files/${key}`;

describe("images still used by a record (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let isImageKeyReferenced: typeof import("./image-references").isImageKeyReferenced;

  before(async () => {
    database = await createTestDatabase("image_references");
    louezDb = await import("@louez/db");
    ({ isImageKeyReferenced } = await import("./image-references"));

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
    ]);
    await louezDb.db.insert(louezDb.productUnits).values([
      {
        id: "irf_unit_b_000000001",
        productId: "irf_product_b_000001",
        identifier: "P-1",
        images: [
          filesUrl(`${STORE}/products/scratch.jpg`),
          bucketUrl(`${STORE}/products/dent.jpg`),
        ],
      },
      {
        id: "irf_unit_c_000000001",
        productId: "irf_product_c_000001",
        identifier: "T-1",
        images: [bucketUrl(`${OTHER_STORE}/products/their-unit.jpg`)],
      },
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

  const storeFolder = (kind: Exclude<ImageFolder["kind"], "avatar">, storeId = STORE) =>
    ({ kind, storeId }) satisfies ImageFolder;

  test("a product photo is used while a product or a unit of the store holds it", async () => {
    const folder = storeFolder("product");
    // The photo in use, by its bucket URL and by its /files path.
    assert.equal(await isImageKeyReferenced(`${STORE}/products/kayak-bg.webp`, folder), true);
    assert.equal(await isImageKeyReferenced(`${STORE}/products/paddle.png`, folder), true);
    // A version kept in the photo's history only.
    assert.equal(await isImageKeyReferenced(`${STORE}/products/kayak.jpg`, folder), true);
    // A unit's photos.
    assert.equal(await isImageKeyReferenced(`${STORE}/products/scratch.jpg`, folder), true);
    assert.equal(await isImageKeyReferenced(`${STORE}/products/dent.jpg`, folder), true);

    // A file no record names, nor one whose name merely contains another's.
    assert.equal(await isImageKeyReferenced(`${STORE}/products/gone.webp`, folder), false);
    assert.equal(await isImageKeyReferenced(`${STORE}/products/ayak.jpg`, folder), false);
    assert.equal(await isImageKeyReferenced(`${STORE}/products/bg.webp`, folder), false);
  });

  test("only the folder owner's records count", async () => {
    assert.equal(
      await isImageKeyReferenced(`${STORE}/products/theirs.png`, storeFolder("product")),
      false,
    );
    assert.equal(
      await isImageKeyReferenced(`${STORE}/products/their-unit.jpg`, storeFolder("product")),
      false,
    );
    assert.equal(
      await isImageKeyReferenced(
        `${OTHER_STORE}/products/theirs.png`,
        storeFolder("product", OTHER_STORE),
      ),
      true,
    );
    // Another kind's records: a category image is no product photo.
    assert.equal(
      await isImageKeyReferenced(`${STORE}/products/water.webp`, storeFolder("product")),
      false,
    );
  });

  test("a category image is used while a category of the store holds it", async () => {
    const folder = storeFolder("category");
    assert.equal(await isImageKeyReferenced(`${STORE}/categories/water.webp`, folder), true);
    assert.equal(await isImageKeyReferenced(`${STORE}/categories/land.webp`, folder), true);
    assert.equal(await isImageKeyReferenced(`${STORE}/categories/theirs.webp`, folder), false);
    assert.equal(await isImageKeyReferenced(`${STORE}/categories/gone.webp`, folder), false);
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
        assert.equal(await isImageKeyReferenced(`${STORE}/logo/${name}`, folder), true, name);
      }
      assert.equal(await isImageKeyReferenced(`${STORE}/logo/theirs.png`, folder), false);
      assert.equal(await isImageKeyReferenced(`${STORE}/logo/old.png`, folder), false);
    }
  });

  test("an inspection photo is used while an inspection of the store holds it", async () => {
    const folder = storeFolder("inspection");
    assert.equal(await isImageKeyReferenced(`${STORE}/inspections/hull.webp`, folder), true);
    assert.equal(await isImageKeyReferenced(`${STORE}/inspections/hull-thumb.webp`, folder), true);
    assert.equal(await isImageKeyReferenced(`${STORE}/inspections/theirs.webp`, folder), false);
    assert.equal(await isImageKeyReferenced(`${STORE}/inspections/gone.webp`, folder), false);
  });

  test("an avatar is used while its user's profile holds it", async () => {
    const mine = { kind: "avatar", userId: USER } satisfies ImageFolder;
    const theirs = { kind: "avatar", userId: OTHER_USER } satisfies ImageFolder;
    assert.equal(await isImageKeyReferenced(`users/${USER}/me.webp`, mine), true);
    assert.equal(await isImageKeyReferenced(`users/${USER}/old.webp`, mine), false);
    assert.equal(await isImageKeyReferenced(`users/${OTHER_USER}/you.webp`, theirs), true);
    assert.equal(await isImageKeyReferenced(`users/${USER}/you.webp`, mine), false);
  });
});
