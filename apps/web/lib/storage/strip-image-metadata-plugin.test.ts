import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import * as nodeModule from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

import sharp from "sharp";

// Every image written through the app's files instance, over an in-memory
// bucket: stored without its metadata, with the type it was sent with,
// whatever form its body takes (bytes, a Blob, a proxied upload's stream).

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
    // files-sdk exports ESM only, through an "import" condition the test's require misses.
    if (specifier === "files-sdk" || specifier.startsWith("files-sdk/")) {
      const entry = specifier === "files-sdk" ? "index.js" : `${specifier.slice(10)}/index.js`;
      return { url: new URL(entry, FILES_SDK).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

/** A photo with a GPS position and a camera in its EXIF. */
const PHOTO = new Uint8Array(
  readFileSync(new URL("./fixtures/photo-with-gps.jpg", import.meta.url)),
);

const filesWithPlugin = async () => {
  const { createFiles } = await import("files-sdk");
  const { memory } = await import("files-sdk/memory");
  const { stripImageMetadataPlugin } = await import("./strip-image-metadata-plugin");
  return createFiles({ adapter: memory(), plugins: [stripImageMetadataPlugin()] });
};

test("an image uploaded in any form is stored without its metadata, with its type", async () => {
  const files = await filesWithPlugin();
  const bodies = {
    bytes: () => PHOTO,
    blob: () => new Blob([PHOTO], { type: "image/jpeg" }),
    stream: () => new Blob([PHOTO]).stream(),
  };
  for (const [form, body] of Object.entries(bodies)) {
    const key = `store_a/products/${form}.jpg`;
    // The Blob names its type; the others are told it, as the router and the API do.
    const options = form === "blob" ? {} : { contentType: "image/jpeg" };
    const uploaded = await files.upload(key, body(), options);

    const stored = await files.download(key);
    const bytes = new Uint8Array(await stored.arrayBuffer());
    assert.equal(stored.type, "image/jpeg", form);
    assert.equal(uploaded.size, bytes.length, form);
    assert.equal((await sharp(bytes).metadata()).exif, undefined, form);
    assert.ok(!Buffer.from(bytes).includes("LouezTestCam"), form);
  }
});

test("a photo already in the bucket is cleaned in place, and a clean one is left alone", async () => {
  const { createFiles } = await import("files-sdk");
  const { memory } = await import("files-sdk/memory");
  const { stripStoredImageMetadata } = await import("./strip-image-metadata-plugin");
  // Sent past the plugin, as a presigned upload is.
  const bucket = createFiles({ adapter: memory() });
  await bucket.upload("store_a/products/sent.jpg", PHOTO, { contentType: "image/jpeg" });

  const cleaned = await stripStoredImageMetadata(bucket, "store_a/products/sent.jpg");

  const stored = new Uint8Array(
    await (await bucket.download("store_a/products/sent.jpg")).arrayBuffer(),
  );
  assert.equal(cleaned?.size, stored.length);
  assert.equal((await sharp(stored).metadata()).exif, undefined);
  assert.equal(await stripStoredImageMetadata(bucket, "store_a/products/sent.jpg"), null);
});
