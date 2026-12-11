import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { eq } from "drizzle-orm";

import type { ApiPorts } from "@louez/api";
import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { ProductImageHistory, ProductImageVersionKind } from "@louez/types";

const APP = "https://app.louez.test";
const OWNER = "sid_owner_user_00001";
const STORE = "sid_store_a_00000001";
const SESSION_HEADER = "x-test-session-user";

interface Bucket {
  upload: (key: string, body: Uint8Array, options: { contentType: string }) => Promise<unknown>;
  exists: (key: string) => Promise<boolean>;
}

/**
 * Photos shared by duplicated products, end to end on a migrated database
 * with storage served from `publicUrl` (S3_PUBLIC_URL): the products are
 * duplicated, edited, archived and deleted through the dashboard's product
 * procedures, then the dashboard's file route is asked to delete what each
 * save dropped, as the product form does once its save went through. A
 * photo stays in the bucket while a product still uses it, and goes with
 * the last one. Call it before anything loads the app's env.
 */
export function describeSharedImageDeletes(publicUrl: string, urlOf: (key: string) => string) {
  process.env.S3_PUBLIC_URL = publicUrl;
  process.env.NEXT_PUBLIC_APP_URL = APP;
  process.env.AUTH_SECRET ??= "shared-image-deletes-secret";

  // The bucket is in memory; the sessions are read from a test header.
  const shared: { files?: Bucket } = {};
  Reflect.set(globalThis, "__louezSharedImageDeletes", shared);
  const directory = mkdtempSync(join(tmpdir(), "louez-shared-image-deletes-"));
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
const shared = globalThis.__louezSharedImageDeletes;
shared.adapter ??= memory();
shared.files ??= createFiles({ adapter: shared.adapter });
export const getImageFiles = () => shared.files;
export const getImageFilesWith = (plugins) =>
  createFiles({ adapter: shared.adapter, plugins: [...plugins] });`,
    ),
    "@/lib/auth": stub(
      "app-auth.mjs",
      `export const auth = async () => ({ user: { id: ${JSON.stringify(OWNER)} } });`,
    ),
    "@/lib/store-context": stub(
      "store-context.mjs",
      `export const getCurrentStore = async () => ({ id: ${JSON.stringify(STORE)} });`,
    ),
    "@louez/auth": stub(
      "auth.mjs",
      `export const auth = {};
export const authInstance = {
  api: {
    getSession: async ({ headers }) => {
      const id = headers.get(${JSON.stringify(SESSION_HEADER)});
      return id ? { user: { id, email: id + "@sid.test" } } : null;
    },
  },
};`,
    ),
  };
  // Its real path, where pnpm puts its own dependencies beside it.
  const filesSdk = pathToFileURL(
    `${realpathSync(fileURLToPath(new URL("../../node_modules/files-sdk", import.meta.url)))}/dist/`,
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
        return { url: new URL(entry, filesSdk).href, shortCircuit: true };
      }
      const url = stubs[specifier];
      return url ? { url, shortCircuit: true } : next(specifier, context);
    },
  });

  describe(
    `shared product photos with S3_PUBLIC_URL=${publicUrl} (database)`,
    { skip: skipWithoutTestDatabase() },
    () => {
      let database: TestDatabase;
      let louezDb: typeof import("@louez/db");
      let utils: typeof import("@louez/utils");
      let appRouter: typeof import("@louez/api/router").appRouter;
      let createRouterClient: typeof import("@orpc/server").createRouterClient;
      let getImageFilesRouter: typeof import("./image-files-router").getImageFilesRouter;
      let counter = 0;

      const ports: ApiPorts = {
        planFeatures: async () => ({ apiAccess: true }),
        runReservationEffects: async () => {},
        insurance: { createContract: async () => null, cancelContract: async () => {} },
        newStores: createTestNewStores(),
        dispatchEffects: () => {},
        storage: createMemoryStorage(),
        urls: createTestUrls(),
        afterCommit: () => {},
      };

      before(async () => {
        database = await createTestDatabase("shared_image_deletes");
        louezDb = await import("@louez/db");
        utils = await import("@louez/utils");
        ({ getImageFilesRouter } = await import("./image-files-router"));
        // packages/api is ES modules: its router needs the CommonJS packages'
        // names by hand. Loaded last, as the mocks change how later modules load.
        await import("@louez/mcp/testing/cjs-named-exports");
        appRouter = (await import("@louez/api/router")).appRouter;
        createRouterClient = (await import("@orpc/server")).createRouterClient;

        await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@sid.test" });
        await louezDb.db
          .insert(louezDb.stores)
          .values({ id: STORE, userId: OWNER, name: "Shared photos", slug: "sid-store" });
        await louezDb.db
          .insert(louezDb.storeMembers)
          .values({ storeId: STORE, userId: OWNER, role: "owner" });
      });

      after(async () => {
        await louezDb?.db.$client.end();
        await database?.drop();
      });

      beforeEach(async () => {
        await louezDb.db.delete(louezDb.productCategories);
        await louezDb.db.delete(louezDb.productUnitEvents);
        await louezDb.db.delete(louezDb.productUnits);
        await louezDb.db.delete(louezDb.products);
      });

      /** The dashboard's product procedures, as the signed-in owner. */
      const products = () =>
        createRouterClient(appRouter.dashboard.products, {
          context: {
            headers: new Headers({
              [SESSION_HEADER]: OWNER,
              cookie: `louez_active_store=${STORE}`,
            }),
            transport: "rpc",
            ports,
            receipt: {},
          },
          path: ["dashboard", "products"],
        });

      const bucket = () => {
        assert.ok(shared.files, "the file route loaded the bucket");
        return shared.files;
      };

      /** A photo uploaded to the store's product folder: its storage key and its URL. */
      async function photo(name: string) {
        counter += 1;
        const key = `${STORE}/products/${counter}-${name}`;
        await bucket().upload(key, new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
          contentType: "image/png",
        });
        return { key, url: urlOf(key) };
      }

      async function product(images: string[], imageHistory: ProductImageHistory[] = []) {
        counter += 1;
        const id = `sid_product_${String(counter).padStart(9, "0")}`;
        await louezDb.db.insert(louezDb.products).values({
          id,
          storeId: STORE,
          name: `Kayak ${counter}`,
          price: "10.00",
          pricingMode: "day",
          images,
          imageHistory,
        });
        return id;
      }

      async function imagesOf(id: string) {
        const [row] = await louezDb.db
          .select({ images: louezDb.products.images, imageHistory: louezDb.products.imageHistory })
          .from(louezDb.products)
          .where(eq(louezDb.products.id, id));
        return utils.collectProductImageUrls(row?.images ?? [], row?.imageHistory ?? []);
      }

      /**
       * Saves the product form with these photos, then deletes what the save
       * dropped, as the product form does once the save went through: each
       * URL the product held before and no longer holds, through the
       * dashboard's file route, by its file name.
       */
      async function save(id: string, images: string[], imageHistory: ProductImageHistory[] = []) {
        const before = await imagesOf(id);
        await products().update({ id, images, imageHistory });
        const kept = new Set(utils.collectProductImageUrls(images, imageHistory));
        for (const url of before.filter((image) => !kept.has(image))) {
          await deleteFile(url);
        }
      }

      /** What the dashboard sends to delete a product photo (`useImageUpload().deleteImage`). */
      async function deleteFile(url: string) {
        const response = await getImageFilesRouter("product").handle(
          new Request(`${APP}/api/files/product`, {
            method: "POST",
            headers: { origin: APP, "content-type": "application/json" },
            body: JSON.stringify({ op: "delete", key: utils.getImageKeyFromUrl(url) }),
          }),
        );
        assert.equal(response.status, 200, url);
        assert.deepEqual(await response.json(), { ok: true });
      }

      const stored = (key: string) => bucket().exists(key);

      test("a photo dropped from a copy stays while the original uses it, and goes with the last use", async () => {
        const shot = await photo("kayak.png");
        const original = await product([shot.url]);
        const copy = await products().duplicate({ id: original });
        assert.deepEqual(copy.images, [shot.url]);

        // The copy drops the photo: the original still shows it.
        await save(copy.id, []);
        assert.equal(await stored(shot.key), true);

        // The original drops it too: nothing uses it any more.
        await save(original, []);
        assert.equal(await stored(shot.key), false);
      });

      test("a photo replaced on either product stays while the other uses it", async () => {
        const shot = await photo("sup.png");
        const original = await product([shot.url]);
        const copy = await products().duplicate({ id: original });

        const replacement = await photo("sup-new.png");
        await save(original, [replacement.url]);
        assert.equal(await stored(shot.key), true);
        assert.deepEqual((await products().get({ id: copy.id })).images, [shot.url]);

        const second = await photo("sup-copy.png");
        await save(copy.id, [second.url]);
        assert.equal(await stored(shot.key), false);
        assert.equal(await stored(replacement.key), true);
        assert.equal(await stored(second.key), true);
      });

      test("deleting or archiving one of two duplicated products keeps the photo of the other", async () => {
        const shot = await photo("canoe.png");
        const original = await product([shot.url]);
        const copy = await products().duplicate({ id: original });

        // Neither deleting nor archiving a product deletes its files; a
        // delete asked for afterwards still finds the surviving product.
        await products().delete({ id: original });
        await deleteFile(shot.url);
        assert.equal(await stored(shot.key), true);

        await products().updateStatus({ id: copy.id, status: "archived" });
        await deleteFile(shot.url);
        assert.equal(await stored(shot.key), true);
        assert.deepEqual((await products().get({ id: copy.id })).images, [shot.url]);

        // The copy deleted in turn: the photo is no one's.
        const surviving = await photo("canoe-copy.png");
        await products().delete({ id: copy.id });
        await deleteFile(shot.url);
        await deleteFile(surviving.url);
        assert.equal(await stored(shot.key), false);
        assert.equal(await stored(surviving.key), false);
      });

      test("AI versions made on a copy never delete the original photo the other product uses", async () => {
        const shot = await photo("bike.png");
        const original = await product([shot.url]);
        const copy = await products().duplicate({ id: original });

        // An AI enhancement and a background removal on the copy, kept in its
        // photo's versions, the enhancement in use (the review accepted it).
        const enhanced = await photo("bike-ai.webp");
        const cutOut = await photo("bike-bg.webp");
        const lineage = (...versions: Array<{ url: string; kind: ProductImageVersionKind }>) =>
          [
            {
              id: "history-bike",
              versions: versions.map(({ url, kind }, index) => ({
                id: `version-${index}`,
                url,
                kind,
              })),
            },
          ] satisfies ProductImageHistory[];
        await save(
          copy.id,
          [enhanced.url],
          lineage(
            { url: shot.url, kind: "original" },
            { url: cutOut.url, kind: "background-removed" },
            { url: enhanced.url, kind: "ai-enhanced" },
          ),
        );

        // The copy deletes the original version from its photo: the original
        // product still shows it.
        await save(
          copy.id,
          [enhanced.url],
          lineage(
            { url: cutOut.url, kind: "background-removed" },
            { url: enhanced.url, kind: "ai-enhanced" },
          ),
        );
        assert.equal(await stored(shot.key), true);

        // A rejected or cancelled result nobody saved goes at once.
        const discarded = await photo("bike-2-ai.webp");
        await deleteFile(discarded.url);
        assert.equal(await stored(discarded.key), false);

        // The copy drops the photo with its versions: only the copy used those.
        await save(copy.id, []);
        assert.equal(await stored(enhanced.key), false);
        assert.equal(await stored(cutOut.key), false);
        assert.equal(await stored(shot.key), true);
        assert.deepEqual((await products().get({ id: original })).images, [shot.url]);
      });
    },
  );
}
