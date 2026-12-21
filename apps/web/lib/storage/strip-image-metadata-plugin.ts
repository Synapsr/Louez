import { handlers, type Body, type Files, type FilesPlugin } from "files-sdk";

import { stripImageMetadata } from "./strip-image-metadata";

/** The bytes of an upload's body, whatever form it takes. */
const bytesOf = async (body: Body): Promise<Uint8Array> => {
  if (body instanceof Uint8Array) return body;
  if (typeof body === "string") return new TextEncoder().encode(body);
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  // A Blob, a File or a stream (a proxied upload, cut at its size limit).
  return new Uint8Array(await new Response(body).arrayBuffer());
};

/**
 * Every image written through the instance is stored without its metadata
 * (`stripImageMetadata`): the dashboard's proxied uploads, the API's and the
 * agents' (`StoragePort.put`), the AI's results. It sits after the checks of
 * the type and size, which see the bytes as they were sent.
 *
 * A dashboard upload sent straight to the bucket with a presigned URL never
 * passes here: its completion cleans it (`stripStoredImageMetadata`).
 */
export const stripImageMetadataPlugin = (): FilesPlugin => ({
  name: "strip-image-metadata",
  wrap: handlers({
    upload: async (operation, next) => {
      const { body } = operation;
      const bytes = await stripImageMetadata(await bytesOf(body));
      // A Blob named its type: the bytes that replace it must keep it.
      const contentType =
        operation.options?.contentType ?? (body instanceof Blob ? body.type : undefined);
      return next({
        ...operation,
        body: bytes,
        options: { ...operation.options, ...(contentType && { contentType }) },
      });
    },
  }),
});

/**
 * Cleans an image already in the bucket: one the dashboard sent there itself,
 * through a presigned URL. It is read, and written again only when it held
 * metadata, through `files` (whose plugins make it public as any upload).
 * The image as now stored, or null when it was clean.
 */
export async function stripStoredImageMetadata(files: Files, key: string) {
  const stored = await files.download(key);
  const bytes = new Uint8Array(await stored.arrayBuffer());
  const stripped = await stripImageMetadata(bytes);
  if (stripped === bytes) return null;
  return files.upload(key, stripped, { contentType: stored.type });
}
