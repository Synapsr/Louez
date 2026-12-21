import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { env as authEnv } from "@louez/auth/env";
import { guardedGet } from "@louez/auth/guarded-fetch";
import {
  IMAGE_UPLOAD_CONFIG,
  IMAGE_UPLOAD_MIME_TYPES,
  type ImageUploadKind,
  type ImageUploadMimeType,
} from "@louez/validations";
import { nanoid } from "nanoid";

import { INLINE_UPLOAD_MAX_BYTES, UPLOAD_STAGING_PREFIX, uploadErrors } from "../contracts/uploads";
import type { LogPort, StoragePort, UploadTarget } from "../platform/ports";

/**
 * Image uploads through the API, for any store-owned kind of image.
 *
 * 1. `createImageUpload` mints a staging key
 *    (`uploads-staging/<storeId>/<folder>/<id>.<ext>`) and says where to send
 *    the bytes: a presigned upload straight to the bucket when the storage
 *    allows it, else the app's upload endpoint (`/api/v1/uploads/<token>`,
 *    platform/uploads.ts) with a signed token. Either works again and again
 *    until it expires, so what a staging key holds may change at any time.
 * 2. The caller sends the bytes there, without its API key.
 * 3. `completeImageUpload` reads what arrived once, checks those bytes
 *    (owner, size, type, the bytes themselves) and writes exactly them to the
 *    image's key in the store's folder (`<id>-<kind>.<ext>`, a shape only
 *    completion writes), publishes that key and returns its URL to set on
 *    the record. A file sent again meanwhile is never published.
 *
 * Nothing in staging is published or served (the app's /files route refuses
 * it). What waits there, an upload refused, never completed or sent again
 * after its completion, is deleted a day later by `purgeStagedUploads` (the
 * cron).
 *
 * A caller that cannot reach the upload URL (an agent in a sandbox whose
 * network allows only Louez) sends the bytes in the call instead, or a public
 * URL Louez downloads through the guarded fetch: `uploadImage` checks them,
 * then stores and publishes them under a fresh key of the store's folder.
 */

/** Kinds the API takes. The avatar is the user's, not the store's: never here. */
export const API_UPLOAD_KINDS = [
  "category",
  "product",
  "logo",
  "hero",
] as const satisfies readonly ImageUploadKind[];
export type ApiUploadKind = (typeof API_UPLOAD_KINDS)[number];

/** How long an upload URL works. */
export const UPLOAD_TTL_SECONDS = 600;

const EXTENSIONS: Record<ImageUploadMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** Bytes the type detection reads. */
export const SNIFF_LENGTH = 12;

/** The image type the first bytes show, or null when they show none we take. */
export function detectImageType(bytes: Uint8Array): ImageUploadMimeType | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)
  ) {
    return "image/png";
  }
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

const isAllowedType = (value: string): value is ImageUploadMimeType =>
  (IMAGE_UPLOAD_MIME_TYPES as readonly string[]).includes(value);

/** The type a key's extension names. */
const typeOfExtension = (extension: string) =>
  IMAGE_UPLOAD_MIME_TYPES.find((type) => EXTENSIONS[type] === extension);

/** `image/png; charset=…` → `image/png`. */
export const baseContentType = (value: string | null | undefined) =>
  (value ?? "").split(";")[0].trim().toLowerCase();

function assertKind(kind: string): asserts kind is ApiUploadKind {
  if (!(API_UPLOAD_KINDS as readonly string[]).includes(kind)) {
    throw uploadErrors.kindNotAllowed(kind);
  }
}

const folderOf = (storeId: string, kind: ApiUploadKind) =>
  `${storeId}/${IMAGE_UPLOAD_CONFIG[kind].folder}/`;

const stagingFolderOf = (storeId: string, kind: ApiUploadKind) =>
  `${UPLOAD_STAGING_PREFIX}${folderOf(storeId, kind)}`;

/**
 * The image's key an upload completes to: a name of its own shape
 * (`<id>-<kind>.<ext>`), longer than every name an upload URL or token is
 * handed (`<id>.<ext>`), so only completion writes it, from checked bytes;
 * and one per kind, as logos and banners share a folder.
 */
const imageKeyOf = (storeId: string, kind: ApiUploadKind, id: string, extension: string) =>
  `${folderOf(storeId, kind)}${id}-${kind}.${extension}`;

// --- Upload tokens -----------------------------------------------------------

/** What an upload token lets its bearer do: put these bytes at this key, until then. */
export interface UploadGrant {
  storeId: string;
  key: string;
  contentType: ImageUploadMimeType;
  maxSize: number;
  expiresAt: number;
}

const signature = (payload: string) =>
  createHmac("sha256", `louez-api-upload:${authEnv.AUTH_SECRET}`)
    .update(payload)
    .digest("base64url");

export function signUploadGrant(grant: UploadGrant): string {
  const payload = Buffer.from(JSON.stringify(grant)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

/** The grant a token carries, or null when it is forged, malformed or expired. */
export function verifyUploadGrant(token: string, now = Date.now()): UploadGrant | null {
  const [payload, mac, extra] = token.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const grant = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as UploadGrant;
    return grant.expiresAt > now ? grant : null;
  } catch {
    return null;
  }
}

// --- Procedures' logic ------------------------------------------------------

export async function createImageUpload(
  storage: StoragePort,
  input: {
    storeId: string;
    kind: ApiUploadKind;
    contentType: string;
    size: number;
    now?: Date;
  },
): Promise<{ key: string; upload: UploadTarget; maxSize: number; expiresAt: Date }> {
  assertKind(input.kind);
  const contentType = baseContentType(input.contentType);
  if (!isAllowedType(contentType)) throw uploadErrors.typeNotAllowed(input.contentType);
  const { maxSize } = IMAGE_UPLOAD_CONFIG[input.kind];
  if (input.size > maxSize) throw uploadErrors.tooLarge(input.size, maxSize);

  const key = `${stagingFolderOf(input.storeId, input.kind)}${nanoid()}.${EXTENSIONS[contentType]}`;
  const expiresAt = new Date((input.now ?? new Date()).getTime() + UPLOAD_TTL_SECONDS * 1000);

  // The bound is the kind's limit, not the declared size: a size off by a few
  // bytes must not make the upload fail at the bucket.
  const direct = await storage.signUpload(key, {
    contentType,
    maxSize,
    expiresIn: UPLOAD_TTL_SECONDS,
  });
  const upload: UploadTarget = direct ?? {
    method: "PUT",
    url: storage.uploadUrl(
      signUploadGrant({
        storeId: input.storeId,
        key,
        contentType,
        maxSize,
        expiresAt: expiresAt.getTime(),
      }),
    ),
    headers: { "content-type": contentType },
  };
  return { key, upload, maxSize, expiresAt };
}

/**
 * The bytes at `key`, read once and checked as an image of `kind` whose name
 * says `declared`: a stored size within the kind's limit (refused before
 * reading), a type the API takes, at most the limit read (the read stops one
 * byte past it), and first bytes showing that type. Null when nothing is
 * there; a refusal otherwise, leaving the object as it is.
 */
async function readChecked(
  storage: StoragePort,
  key: string,
  kind: ApiUploadKind,
  declared: ImageUploadMimeType,
): Promise<{ bytes: Uint8Array; contentType: ImageUploadMimeType } | null> {
  const stored = await storage.head(key);
  if (!stored) return null;
  const { maxSize } = IMAGE_UPLOAD_CONFIG[kind];
  if (stored.size > maxSize) throw uploadErrors.tooLarge(stored.size, maxSize);
  const contentType = baseContentType(stored.contentType);
  if (!isAllowedType(contentType)) throw uploadErrors.typeNotAllowed(contentType);

  const bytes = await storage.read(key, maxSize + 1);
  if (!bytes) return null;
  if (bytes.byteLength > maxSize) throw uploadErrors.tooLarge(null, maxSize);
  const found = detectImageType(bytes.subarray(0, SNIFF_LENGTH));
  if (found !== contentType || found !== declared) {
    throw uploadErrors.contentInvalid(declared, found);
  }
  return { bytes, contentType: found };
}

/**
 * Checks an upload and publishes it. Only a staging key this store minted for
 * this kind passes. The staging file is read once and checked
 * (`readChecked`), and those bytes are written to the image's key
 * (`imageKeyOf`), with the type they show, and published there (the storage
 * strips a photo's metadata as it writes it); the staging
 * file is then deleted. A refused file is left private in staging. Once the
 * image is in place, completing again checks it again and publishes it,
 * never reading staging again, whatever was sent there since. Simultaneous
 * completions of one upload each write bytes they checked, and one of them
 * stays: the answer describes the image as stored once published.
 */
export async function completeImageUpload(
  storage: StoragePort,
  input: { storeId: string; kind: ApiUploadKind; key: string },
  log?: LogPort,
): Promise<{ key: string; url: string; contentType: string; size: number }> {
  assertKind(input.kind);
  const staging = stagingFolderOf(input.storeId, input.kind);
  const name = input.key.startsWith(staging) ? input.key.slice(staging.length) : null;
  const match = name ? /^([A-Za-z0-9_-]{21})\.(jpg|png|gif|webp)$/.exec(name) : null;
  const declared = match ? typeOfExtension(match[2]) : undefined;
  if (!match || !declared) throw uploadErrors.notOwned();
  const key = imageKeyOf(input.storeId, input.kind, match[1], match[2]);

  const inPlace = await readChecked(storage, key, input.kind, declared);
  if (!inPlace) {
    const sent = await readChecked(storage, input.key, input.kind, declared);
    if (!sent) throw uploadErrors.notFound(input.key);
    // Only these bytes were checked, so only they are published: the file
    // may be sent again to staging at any time.
    await storage.put(key, sent.bytes, sent.contentType);
  }
  const url = await storage.publish(key);
  if (!inPlace) {
    // The image is in place: a staging file left behind goes with the cron.
    await storage.delete(input.key).catch((cleanup: unknown) => {
      logError(log, cleanupFailure(input.key, input.kind, cleanup));
    });
  }
  const image = await storage.head(key);
  if (!image) throw uploadErrors.notFound(input.key);
  return { key, url, contentType: baseContentType(image.contentType), size: image.size };
}

/** How long an upload may wait in staging before the cron deletes it. */
export const UPLOAD_STAGING_TTL_MS = 24 * 60 * 60 * 1000;
/** Objects the cron deletes from staging in one run, at most. */
export const PURGE_MAX_DELETES = 200;
/** Failed deletes after which a run stops: the storage is likely refusing them all. */
export const PURGE_MAX_FAILURES = 50;
/**
 * Pages of staging the cron lists in one run, at most: only a safety net, as
 * a run ends at its budget or at the end of the listing.
 */
export const PURGE_MAX_PAGES = 100;

/**
 * Deletes what waited in staging longer than a day: uploads refused, never
 * completed, or sent again once completed. A run lists staging until it has
 * deleted `PURGE_MAX_DELETES` objects, failed `PURGE_MAX_FAILURES` deletes,
 * or reached the end of the listing, so neither recent uploads nor a few
 * objects that will not go hold older ones back. A delete that fails is
 * logged and skipped, left to a later run. Returns how many objects went,
 * and how many could not.
 */
export async function purgeStagedUploads(
  storage: StoragePort,
  options: { now?: Date; log?: LogPort } = {},
): Promise<{ deleted: number; failed: number }> {
  const cutoff = (options.now ?? new Date()).getTime() - UPLOAD_STAGING_TTL_MS;
  let cursor: string | undefined;
  let deleted = 0;
  let failed = 0;
  for (let page = 0; page < PURGE_MAX_PAGES; page++) {
    const listed = await storage.list(UPLOAD_STAGING_PREFIX, cursor);
    for (const item of listed.items) {
      // A date the storage does not give is no reason to delete.
      if (!item.lastModified || item.lastModified.getTime() > cutoff) continue;
      try {
        await storage.delete(item.key);
        deleted++;
      } catch (error) {
        logError(options.log, cleanupFailure(item.key, null, error));
        failed++;
      }
      if (deleted === PURGE_MAX_DELETES || failed === PURGE_MAX_FAILURES) {
        return { deleted, failed };
      }
    }
    if (!listed.cursor) break;
    cursor = listed.cursor;
  }
  return { deleted, failed };
}
// --- Bytes in the call, or a public URL ----------------------------------------

/** Time given to each request of an import and to reading its body. */
const IMPORT_TIMEOUT_MS = 10_000;
const IMPORT_MAX_REDIRECTS = 3;
/**
 * Imports downloading at once in this process; each holds up to the kind's
 * limit. An import keeps its place until its transport calls have settled,
 * past its own deadline: a transport that ignores its abort signal still runs.
 */
export const MAX_IMPORTS_IN_FLIGHT = 4;
let importsInFlight = 0;

/**
 * Where an uploaded image comes from: its bytes in the call (base64, or a
 * `data:image/…;base64,` URL), or a public HTTPS URL. Exactly one.
 */
export interface ImageSource {
  contentBase64?: string;
  /** The type the caller declares for inline bytes; the bytes must show it. */
  contentType?: string;
  imageUrl?: string;
}

const DATA_URL = /^data:([^;,]*)(?:;[^,]*)?;base64,/i;

/** The bytes of a base64 text, refused past `maxBytes` before decoding it. */
function decodeInline(
  contentBase64: string,
  contentType: string | undefined,
  maxBytes: number,
): { bytes: Uint8Array; declared: string | null } {
  let text = contentBase64;
  let declared = contentType ? baseContentType(contentType) : null;
  const dataUrl = DATA_URL.exec(text);
  if (dataUrl) {
    text = text.slice(dataUrl[0].length);
    declared ??= baseContentType(dataUrl[1]) || null;
  }
  text = text.replace(/\s+/g, "");
  const match = /^([A-Za-z0-9+/_-]*)(={0,2})$/.exec(text);
  const data = match?.[1] ?? "";
  const padding = match?.[2].length ?? 0;
  // Padding only completes the last group of four: `==` after a full group,
  // or a group of one character, is no base64.
  if (
    !match ||
    data.length % 4 === 1 ||
    (padding > 0 && (text.length % 4 !== 0 || (4 - (data.length % 4)) % 4 !== padding))
  ) {
    throw uploadErrors.base64Invalid();
  }
  const size = Math.floor((data.length * 3) / 4);
  if (size > maxBytes) throw uploadErrors.inlineTooLarge(size, maxBytes);
  const decoded = Buffer.from(data, "base64");
  if (decoded.byteLength > maxBytes)
    throw uploadErrors.inlineTooLarge(decoded.byteLength, maxBytes);
  // A view of the decoded bytes, not a copy.
  return {
    bytes: new Uint8Array(decoded.buffer, decoded.byteOffset, decoded.byteLength),
    declared,
  };
}

/** The bytes at a public HTTPS URL, through the guarded fetch, at most `maxBytes`. */
async function download(imageUrl: string, maxBytes: number): Promise<Uint8Array> {
  if (importsInFlight >= MAX_IMPORTS_IN_FLIGHT) throw uploadErrors.importBusy();
  importsInFlight++;
  const running: Promise<unknown>[] = [];
  try {
    const result = await guardedGet(imageUrl, {
      accept: IMAGE_UPLOAD_MIME_TYPES.join(","),
      maxBytes,
      timeoutMs: IMPORT_TIMEOUT_MS,
      maxRedirects: IMPORT_MAX_REDIRECTS,
      track: (work) => running.push(work),
    });
    if (result.ok) return result.body;
    if (result.reason === "too_large") throw uploadErrors.tooLarge(null, maxBytes);
    throw uploadErrors.urlUnreachable(result.reason, result.status ?? null);
  } finally {
    // The answer may come at the deadline while a lookup still runs: the
    // place is freed once every call this import started has settled.
    void Promise.allSettled(running).then(() => {
      importsInFlight--;
    });
  }
}

/**
 * Uploads an image sent in the call (base64) or found at a public URL. The
 * bytes are checked before anything is stored: the size, and the type, the
 * one they show, never the declared one alone (a declared type that differs
 * is refused). They then go under a fresh key of the store's folder for the
 * kind, published there: no staging, since nobody else can change them. The
 * storage writes them without their metadata (EXIF, GPS position, XMP), as
 * every image it stores.
 */
export async function uploadImage(
  storage: StoragePort,
  input: {
    storeId: string;
    kind: ApiUploadKind;
    source: ImageSource;
  },
  log?: LogPort,
): Promise<{ key: string; url: string; contentType: string; size: number }> {
  assertKind(input.kind);
  const { maxSize } = IMAGE_UPLOAD_CONFIG[input.kind];
  const { contentBase64, contentType, imageUrl } = input.source;
  if ((contentBase64 === undefined) === (imageUrl === undefined)) {
    throw uploadErrors.sourceInvalid();
  }

  let bytes: Uint8Array;
  let declared: string | null = null;
  if (imageUrl !== undefined) {
    bytes = await download(imageUrl, maxSize);
  } else {
    const maxBytes = Math.min(maxSize, INLINE_UPLOAD_MAX_BYTES);
    ({ bytes, declared } = decodeInline(contentBase64 ?? "", contentType, maxBytes));
  }

  if (declared !== null && !isAllowedType(declared)) throw uploadErrors.typeNotAllowed(declared);
  const found = detectImageType(bytes.subarray(0, SNIFF_LENGTH));
  if (!found || (declared !== null && found !== declared)) {
    throw uploadErrors.contentInvalid(declared ?? "JPEG, PNG, GIF or WebP", found);
  }

  const key = `${folderOf(input.storeId, input.kind)}${nanoid()}.${EXTENSIONS[found]}`;
  try {
    await storage.put(key, bytes, found);
    const url = await storage.publish(key);
    // The storage may store fewer bytes than sent: it strips a photo's metadata.
    const size = (await storage.head(key))?.size ?? bytes.byteLength;
    return { key, url, contentType: found, size };
  } catch (error) {
    // Nobody else knows this key: a failed upload leaves nothing behind, so
    // a retry does not add a second object.
    await storage.delete(key).catch((cleanup: unknown) => {
      logError(log, cleanupFailure(key, input.kind, cleanup));
    });
    throw error;
  }
}

/** Logs through the app's logger (`LogPort`), or as one JSON line on stderr without one. */
function logError(log: LogPort | undefined, event: ReturnType<typeof cleanupFailure>) {
  if (log) log.error(event);
  else console.error(JSON.stringify(event));
}

/**
 * The log event of an object an upload, or the cron's purge of staging (no
 * kind), could not delete: an opaque reference to it (the start of the key's
 * SHA-256: an operator finds the object by hashing the keys of the store's
 * folder), never the key itself, and the error's name, code and HTTP status,
 * never the provider's message or the error object.
 */
export function cleanupFailure(key: string, kind: ApiUploadKind | null, error: unknown) {
  const fields = typeof error === "object" && error !== null ? error : {};
  const pick = (name: string): unknown => (fields as Record<string, unknown>)[name];
  const metadata = pick("$metadata");
  const status =
    pick("status") ??
    pick("statusCode") ??
    (typeof metadata === "object" && metadata !== null
      ? (metadata as { httpStatusCode?: unknown }).httpStatusCode
      : undefined);
  const code = pick("code") ?? pick("Code");
  return {
    event: "image_upload.cleanup_failed",
    objectRef: createHash("sha256").update(key).digest("hex").slice(0, 16),
    kind,
    error: {
      name: error instanceof Error ? error.name : typeof error,
      code: typeof code === "string" || typeof code === "number" ? code : null,
      status: typeof status === "number" ? status : null,
    },
  };
}
