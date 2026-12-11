import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

import { closeNetworkForSuite } from "@/lib/testing/network-guard";

closeNetworkForSuite();

// The dashboard's file route, through the real files-sdk router over an
// in-memory bucket: an upload takes the key the router mints, never one the
// caller names, such as a name only an API upload's completion writes; a
// delete keeps an image a record of the caller's store (or, for an avatar,
// of the caller) still uses, and answers as a delete does.

const APP = "https://app.louez.test";
process.env.NEXT_PUBLIC_APP_URL = APP;
process.env.AUTH_SECRET ??= "image-files-router-test-secret";

const directory = mkdtempSync(join(tmpdir(), "louez-image-files-router-"));
const stub = (name: string, source: string) => {
  const path = join(directory, name);
  writeFileSync(path, source);
  return pathToFileURL(path).href;
};
interface Bucket {
  upload: (key: string, body: Uint8Array, options: { contentType: string }) => Promise<unknown>;
  exists: (key: string) => Promise<boolean>;
  list: () => Promise<{ items: unknown[] }>;
}
// What the stubs share with the test, however many times they load: the
// bucket, the keys a record uses, the keys whose check fails, and each check
// the route asked for.
const shared: {
  files?: Bucket;
  referenced: Set<string>;
  failing: Set<string>;
  checks: Array<{ key: string; folder: unknown }>;
} = { referenced: new Set(), failing: new Set(), checks: [] };
Reflect.set(globalThis, "__louezImageFilesRouterTest", shared);
const filesStub = stub(
  "files.mjs",
  `import { createFiles } from "files-sdk";
import { memory } from "files-sdk/memory";
const shared = globalThis.__louezImageFilesRouterTest;
shared.adapter ??= memory();
shared.files ??= createFiles({ adapter: shared.adapter });
export const getImageFiles = () => shared.files;
export const getImageFilesWith = (plugins) =>
  createFiles({ adapter: shared.adapter, plugins: [...plugins] });`,
);
const stubs: Record<string, string> = {
  "@/lib/storage/files": filesStub,
  "@/lib/uploads/image-references": stub(
    "image-references.mjs",
    `const shared = globalThis.__louezImageFilesRouterTest;
export const deleteImageUnlessReferenced = async (key, folder, remove) => {
  shared.checks.push({ key, folder });
  if (shared.failing.has(key)) throw new Error("The database did not answer");
  if (shared.referenced.has(key)) return false;
  await remove();
  return true;
};`,
  ),
  "@/lib/auth": stub("auth.mjs", 'export const auth = async () => ({ user: { id: "user_a" } });'),
  "@/lib/store-context": stub(
    "store-context.mjs",
    'export const getCurrentStore = async () => ({ id: "store_a" });',
  ),
};
// Its real path, where pnpm puts its own dependencies beside it.
const FILES_SDK = pathToFileURL(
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
    const stubbed = stubs[specifier];
    if (stubbed) return { url: stubbed, shortCircuit: true };
    // files-sdk exports ESM only, through an "import" condition the test's require misses.
    if (specifier === "files-sdk" || specifier.startsWith("files-sdk/")) {
      const entry = specifier === "files-sdk" ? "index.js" : `${specifier.slice(10)}/index.js`;
      return { url: new URL(entry, FILES_SDK).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

/** The in-memory bucket the route writes to. */
const bucket = async () => {
  await import(filesStub);
  assert.ok(shared.files);
  return shared.files;
};

const png = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
};

test("a dashboard upload to a key it names is refused, and nothing is stored", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  const files = await bucket();
  // A 3 MB banner under a logo's image key, in the folder logos and banners share.
  for (const key of ["aaaaaaaaaaaaaaaaaaaaa-logo.png", "banner.png"]) {
    const response = await getImageFilesRouter("hero").handle(
      new Request(`${APP}/api/files/hero?op=upload&key=${key}`, {
        method: "PUT",
        headers: { origin: APP, "content-type": "image/png" },
        body: png(3 * 1024 * 1024),
      }),
    );
    assert.equal(response.status, 401, key);
  }
  assert.deepEqual((await files.list()).items, []);
});

test("a dashboard upload under the key the router mints is still taken", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  const response = await getImageFilesRouter("hero").handle(
    new Request(`${APP}/api/files/hero`, {
      method: "POST",
      headers: { origin: APP, "content-type": "application/json" },
      body: JSON.stringify({
        op: "presign",
        files: [{ name: "banner.png", type: "image/png", size: 1024 }],
      }),
    }),
  );
  assert.equal(response.status, 200);
  const { uploads } = (await response.json()) as { uploads: Array<{ key: string }> };
  assert.match(uploads[0]?.key ?? "", /^[0-9a-f-]{36}\.png$/);
});

const store = async (...keys: string[]) => {
  const files = await bucket();
  for (const key of keys) await files.upload(key, png(16), { contentType: "image/png" });
};

/** What the dashboard sends to drop images (`useFiles().delete`). */
const deleteRequest = (kind: string, body: Record<string, unknown>) =>
  new Request(`${APP}/api/files/${kind}`, {
    method: "POST",
    headers: { origin: APP, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("a delete keeps an image a record of the store still uses, and answers as a delete does", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  await store("store_a/products/shared.png");
  shared.referenced.add("store_a/products/shared.png");
  shared.checks.length = 0;

  const response = await getImageFilesRouter("product").handle(
    deleteRequest("product", { op: "delete", key: "shared.png" }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(await (await bucket()).exists("store_a/products/shared.png"), true);
  // Looked for in the records of the store the request was scoped to.
  assert.deepEqual(shared.checks, [
    { key: "store_a/products/shared.png", folder: { kind: "product", storeId: "store_a" } },
  ]);
});

test("a delete of an image no record uses removes it", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  await store("store_a/products/dropped.png");

  const response = await getImageFilesRouter("product").handle(
    deleteRequest("product", { op: "delete", key: "dropped.png" }),
  );

  assert.equal(response.status, 200);
  assert.equal(await (await bucket()).exists("store_a/products/dropped.png"), false);
});

test("a bulk delete keeps the images records use and removes the others", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  await store("store_a/categories/kept.png", "store_a/categories/gone.png");
  shared.referenced.add("store_a/categories/kept.png");
  shared.checks.length = 0;

  const response = await getImageFilesRouter("category").handle(
    deleteRequest("category", { op: "delete-many", keys: ["kept.png", "gone.png"] }),
  );

  assert.equal(response.status, 200);
  // The caller's use of both is gone: both answer as deleted.
  assert.deepEqual(await response.json(), { deleted: ["kept.png", "gone.png"] });
  const files = await bucket();
  assert.equal(await files.exists("store_a/categories/kept.png"), true);
  assert.equal(await files.exists("store_a/categories/gone.png"), false);
  assert.deepEqual(
    shared.checks.map(({ key }) => key),
    ["store_a/categories/kept.png", "store_a/categories/gone.png"],
  );
});

test("an avatar's delete looks in the records of the signed-in user", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  await store("users/user_a/me.png");
  shared.referenced.add("users/user_a/me.png");
  shared.checks.length = 0;

  const response = await getImageFilesRouter("avatar").handle(
    deleteRequest("avatar", { op: "delete", key: "me.png" }),
  );

  assert.equal(response.status, 200);
  assert.equal(await (await bucket()).exists("users/user_a/me.png"), true);
  assert.deepEqual(shared.checks, [
    { key: "users/user_a/me.png", folder: { kind: "avatar", userId: "user_a" } },
  ]);
});

test("a delete whose check fails deletes nothing and fails", async () => {
  const { getImageFilesRouter } = await import("./image-files-router");
  await store("store_a/products/unchecked.png");
  shared.failing.add("store_a/products/unchecked.png");

  const response = await getImageFilesRouter("product").handle(
    deleteRequest("product", { op: "delete", key: "unchecked.png" }),
  );

  assert.notEqual(response.status, 200);
  assert.equal(await (await bucket()).exists("store_a/products/unchecked.png"), true);
});
