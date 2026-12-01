import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// Deleting an inspection photo on a migrated database, its files in an
// in-memory bucket: the photo's row goes first, then its files, unless
// another photo of the store still uses them. A file the storage fails to
// delete stays behind, the photo deleted all the same.

const STORE = "idp_store_a_00000001";
const USER = "idp_user_a_000000001";
const CUSTOMER = "idp_customer_a_00001";

interface Bucket {
  upload: (key: string, body: Uint8Array, options: { contentType: string }) => Promise<unknown>;
  exists: (key: string) => Promise<boolean>;
}
// What the stubs share with the test: the bucket, the keys whose delete the
// storage refuses, and what was logged.
const shared: { files?: Bucket; failing: Set<string>; warnings: unknown[] } = {
  failing: new Set(),
  warnings: [],
};
Reflect.set(globalThis, "__louezInspectionPhotoDeletes", shared);

const directory = mkdtempSync(join(tmpdir(), "louez-inspection-photo-deletes-"));
after(() => rmSync(directory, { recursive: true }));
const stub = (name: string, source: string) => {
  const path = join(directory, name);
  writeFileSync(path, source);
  return pathToFileURL(path).href;
};
const stubs: Record<string, string> = {
  "@/lib/storage/files": stub(
    "files.mjs",
    `import { createFiles } from "files-sdk";
import { memory } from "files-sdk/memory";
const shared = globalThis.__louezInspectionPhotoDeletes;
shared.files ??= createFiles({ adapter: memory() });
export const getImageFiles = () => ({
  url: (key) => shared.files.url(key),
  delete: async (key) => {
    if (shared.failing.has(key)) throw new Error("The storage did not answer");
    return shared.files.delete(key);
  },
});`,
  ),
  "@/lib/evlog": stub(
    "evlog.mjs",
    `const shared = globalThis.__louezInspectionPhotoDeletes;
export const log = { warn: (event) => shared.warnings.push(event) };`,
  ),
  "@/lib/store-context": stub(
    "store-context.mjs",
    `export const getCurrentStore = async () => ({ id: ${JSON.stringify(STORE)}, userId: ${JSON.stringify(USER)} });`,
  ),
  "next/cache": stub("next-cache.mjs", "export const revalidatePath = () => undefined;"),
  "@/lib/product-analytics/analytics": stub(
    "analytics.mjs",
    "export const captureReservationActionSucceeded = async () => {};",
  ),
  "@/lib/test-reservations/lifecycle": stub(
    "lifecycle.mjs",
    "export const captureTestInspection = async () => {};",
  ),
};
// Its real path, where pnpm puts its own dependencies beside it.
const FILES_SDK = pathToFileURL(
  `${realpathSync(fileURLToPath(new URL("../../../../../../node_modules/files-sdk", import.meta.url)))}/dist/`,
);
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    // files-sdk exports ESM only, through an "import" condition the test's require misses.
    if (specifier === "files-sdk" || specifier.startsWith("files-sdk/")) {
      const entry = specifier === "files-sdk" ? "index.js" : `${specifier.slice(10)}/index.js`;
      return { url: new URL(entry, FILES_SDK).href, shortCircuit: true };
    }
    const url = stubs[specifier];
    return url ? { url, shortCircuit: true } : next(specifier, context);
  },
});

describe("deleting an inspection photo (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let actions: typeof import("./actions");
  let counter = 0;

  before(async () => {
    database = await createTestDatabase("inspection_photo_deletes");
    louezDb = await import("@louez/db");
    actions = await import("./actions");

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
    await louezDb.db.insert(louezDb.reservations).values({
      id: "idp_reservation_0001",
      storeId: STORE,
      customerId: CUSTOMER,
      number: "idp-1",
      status: "confirmed",
      startDate: new Date("2031-05-10T09:00:00.000Z"),
      endDate: new Date("2031-05-12T09:00:00.000Z"),
      subtotalAmount: "10.00",
      depositAmount: "0.00",
      totalAmount: "10.00",
    });
    await louezDb.db.insert(louezDb.inspections).values({
      id: "idp_inspection_00001",
      storeId: STORE,
      reservationId: "idp_reservation_0001",
      type: "departure",
    });
    await louezDb.db.insert(louezDb.inspectionItems).values({
      id: "idp_inspect_item_001",
      inspectionId: "idp_inspection_00001",
      reservationItemId: "idp_res_item_0000001",
      productSnapshot: { name: "Kayak" },
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  const bucket = () => {
    assert.ok(shared.files, "the action loaded the bucket");
    return shared.files;
  };

  /** A photo row of the inspection, with its files in the bucket. */
  async function photo(photoKey: string, thumbnailKey: string) {
    counter += 1;
    const id = `idp_photo_${String(counter).padStart(11, "0")}`;
    for (const key of [photoKey, thumbnailKey]) {
      await bucket().upload(key, new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        contentType: "image/png",
      });
    }
    await louezDb.db.insert(louezDb.inspectionPhotos).values({
      id,
      inspectionItemId: "idp_inspect_item_001",
      photoKey,
      photoUrl: `/files/${photoKey}`,
      thumbnailKey,
      thumbnailUrl: `/files/${thumbnailKey}`,
    });
    return id;
  }

  const rowExists = async (id: string) =>
    (
      await louezDb.db
        .select({ id: louezDb.inspectionPhotos.id })
        .from(louezDb.inspectionPhotos)
        .where(eq(louezDb.inspectionPhotos.id, id))
    ).length > 0;

  test("a photo's row and files are deleted", async () => {
    const id = await photo(`${STORE}/inspections/bow.webp`, `${STORE}/inspections/bow-thumb.webp`);

    assert.deepEqual(await actions.deleteInspectionPhoto(id), { success: true });

    assert.equal(await rowExists(id), false);
    assert.equal(await bucket().exists(`${STORE}/inspections/bow.webp`), false);
    assert.equal(await bucket().exists(`${STORE}/inspections/bow-thumb.webp`), false);
  });

  test("a file another photo of the store still uses stays until that photo goes", async () => {
    const hull = `${STORE}/inspections/hull.webp`;
    const first = await photo(hull, `${STORE}/inspections/hull-thumb-1.webp`);
    const second = await photo(hull, `${STORE}/inspections/hull-thumb-2.webp`);

    assert.deepEqual(await actions.deleteInspectionPhoto(first), { success: true });
    assert.equal(await rowExists(first), false);
    assert.equal(await bucket().exists(hull), true);
    assert.equal(await bucket().exists(`${STORE}/inspections/hull-thumb-1.webp`), false);

    assert.deepEqual(await actions.deleteInspectionPhoto(second), { success: true });
    assert.equal(await bucket().exists(hull), false);
    assert.equal(await bucket().exists(`${STORE}/inspections/hull-thumb-2.webp`), false);
  });

  test("a file the storage fails to delete stays behind; the photo is deleted all the same", async () => {
    const key = `${STORE}/inspections/stern.webp`;
    const id = await photo(key, `${STORE}/inspections/stern-thumb.webp`);
    shared.failing.add(key);
    shared.warnings.length = 0;

    assert.deepEqual(await actions.deleteInspectionPhoto(id), { success: true });

    assert.equal(await rowExists(id), false);
    assert.equal(await bucket().exists(key), true);
    assert.equal(await bucket().exists(`${STORE}/inspections/stern-thumb.webp`), false);
    assert.equal(shared.warnings.length, 1);
  });
});
