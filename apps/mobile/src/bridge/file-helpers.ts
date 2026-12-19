/**
 * File checks shared by the bridge validation and the file handler. Pure (no
 * React Native import) for `node --test`.
 *
 * The dashboard hands over contracts, invoices and inspection reports (PDF),
 * exports (CSV, JSON, ZIP, spreadsheets), the calendar feed (ICS) and
 * photos. Nothing scriptable (HTML, SVG, JS) is ever written or shown.
 */

export const ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "text/csv",
  "application/json",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/calendar",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
]);

/** Kinds the native preview shows (Quick Look on iOS; other types go to the share sheet on Android). */
export const PREVIEW_MIME_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
]);

export const MIME_EXTENSIONS: Readonly<Record<string, string>> = {
  "application/pdf": ".pdf",
  "text/csv": ".csv",
  "application/json": ".json",
  "application/zip": ".zip",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "text/calendar": ".ics",
  "text/plain": ".txt",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
};

/** Uniform Type Identifiers for the iOS share sheet. */
export const MIME_UTIS: Readonly<Record<string, string>> = {
  "application/pdf": "com.adobe.pdf",
  "text/csv": "public.comma-separated-values-text",
  "application/json": "public.json",
  "application/zip": "public.zip-archive",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    "org.openxmlformats.spreadsheetml.sheet",
  "text/calendar": "com.apple.ical.ics",
  "text/plain": "public.plain-text",
  "image/jpeg": "public.jpeg",
  "image/png": "public.png",
  "image/webp": "org.webmproject.webp",
  "image/heic": "public.heic",
};

const MIME_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,127}(;.{0,100})?$/i;

/** `Text/CSV; charset=utf-8` → `text/csv`. */
export function normalizeMimeType(raw: string): string {
  return (raw.split(";")[0] ?? "").trim().toLowerCase();
}

export function isAllowedMimeType(value: unknown): value is string {
  return (
    typeof value === "string" &&
    MIME_PATTERN.test(value) &&
    ALLOWED_MIME_TYPES.has(normalizeMimeType(value))
  );
}

/**
 * Control characters (C0, C1, line separators) and the marks that reorder
 * text, with which `invoice\u202Efdp.exe` reads as `invoiceexe.pdf`.
 */
const UNSAFE_NAME_CHARACTER =
  // oxlint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const UNSAFE_NAME_CHARACTERS = new RegExp(UNSAFE_NAME_CHARACTER.source, "g");

export function isValidFilename(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 200) return false;
  if (/[\\/]/.test(trimmed) || trimmed.includes("..")) return false;
  return !UNSAFE_NAME_CHARACTER.test(trimmed);
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export function isValidBase64(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    value.length % 4 === 0 &&
    BASE64_PATTERN.test(value)
  );
}

export function decodedBase64Length(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, (base64.length * 3) / 4 - padding);
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET.charCodeAt(i)] = i;

const sextet = (code: number): number => (code < 128 ? (LOOKUP[code] ?? 255) : 255);

/** Base64 → bytes, identical under Hermes and Node. Throws on bad input. */
export function decodeBase64(base64: string): Uint8Array {
  if (base64.length === 0 || base64.length % 4 !== 0) throw new Error("Invalid base64 length");
  const length = decodedBase64Length(base64);
  const out = new Uint8Array(length);
  let o = 0;
  for (let i = 0; i < base64.length; i += 4) {
    const c2 = base64.charCodeAt(i + 2);
    const c3 = base64.charCodeAt(i + 3);
    const v0 = sextet(base64.charCodeAt(i));
    const v1 = sextet(base64.charCodeAt(i + 1));
    const v2 = c2 === 61 ? 0 : sextet(c2);
    const v3 = c3 === 61 ? 0 : sextet(c3);
    if (v0 === 255 || v1 === 255 || v2 === 255 || v3 === 255)
      throw new Error("Invalid base64 character");
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (o < length) out[o++] = (triple >> 16) & 0xff;
    if (o < length) out[o++] = (triple >> 8) & 0xff;
    if (o < length) out[o++] = triple & 0xff;
  }
  return out;
}

function startsWithAscii(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  return true;
}

function skipBomAndSpaces(bytes: Uint8Array): number {
  let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  while (
    i < bytes.length &&
    (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)
  )
    i++;
  return i;
}

function hasNullByte(bytes: Uint8Array, limit = 512): boolean {
  const end = Math.min(bytes.length, limit);
  for (let i = 0; i < end; i++) if (bytes[i] === 0) return true;
  return false;
}

function looksLikeMarkup(bytes: Uint8Array): boolean {
  const start = skipBomAndSpaces(bytes);
  let head = "";
  for (let i = start; i < Math.min(bytes.length, start + 24); i++)
    head += String.fromCharCode(bytes[i] ?? 0);
  head = head.toLowerCase();
  return ["<!doctype html", "<html", "<script", "<svg", "<?php"].some((tag) =>
    head.startsWith(tag),
  );
}

/**
 * True when the file's first bytes match its declared type (or, for text, are
 * text that is not markup). Checked on the first chunk, before anything is
 * written: a page cannot pass an HTML or executable file off as a PDF.
 */
export function matchesFileSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.byteLength === 0) return false;
  switch (normalizeMimeType(mimeType)) {
    case "application/pdf":
      return startsWithAscii(bytes, "%PDF-");
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png":
      return startsWithAscii(bytes, "\x89PNG\r\n\x1a\n");
    case "image/webp":
      return startsWithAscii(bytes, "RIFF") && startsWithAscii(bytes, "WEBP", 8);
    case "image/heic":
      return startsWithAscii(bytes, "ftyp", 4);
    case "application/zip":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return startsWithAscii(bytes, "PK\x03\x04") || startsWithAscii(bytes, "PK\x05\x06");
    case "text/calendar":
      return (
        !hasNullByte(bytes) && startsWithAscii(bytes, "BEGIN:VCALENDAR", skipBomAndSpaces(bytes))
      );
    case "application/json": {
      if (hasNullByte(bytes)) return false;
      const first = String.fromCharCode(bytes[skipBomAndSpaces(bytes)] ?? 0);
      return first === "{" || first === "[";
    }
    case "text/csv":
    case "text/plain":
      return !hasNullByte(bytes) && !looksLikeMarkup(bytes);
    default:
      return false;
  }
}

/**
 * A safe file name with the extension of its type (the share sheet and the
 * receiving apps read the type from it).
 */
export function safeFilename(raw: string, mimeType: string): string {
  const extension = MIME_EXTENSIONS[normalizeMimeType(mimeType)] ?? "";
  const base = raw
    .replace(UNSAFE_NAME_CHARACTERS, "")
    .trim()
    // `#` and `%` would end or escape the file's URI in the receiving app.
    .replace(/[\\/:*?"<>|#%]/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.-]+/, "")
    .slice(0, 120);
  if (!base) return `louez${extension}`;
  const lower = base.toLowerCase();
  if (!extension || lower.endsWith(extension) || (extension === ".jpg" && lower.endsWith(".jpeg")))
    return base;
  return `${base}${extension}`;
}

export function utiForMimeType(mimeType: string): string | undefined {
  return MIME_UTIS[normalizeMimeType(mimeType)];
}
