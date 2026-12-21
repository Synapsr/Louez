/**
 * Transport envelope proving which frame sent a bridge message.
 *
 * The injected script (injected.ts) runs in the main frame only and wraps
 * every message in an envelope carrying a random nonce made for this mount
 * of the WebView, kept in a closure the page cannot enumerate. Embedded
 * frames can reach the native message handler too, but a cross-origin frame
 * cannot read the main frame's closure, so it cannot make a valid envelope.
 * Pure (no React Native import) for `node --test`.
 */
import { LOUEZ_NATIVE_FILE_CHUNK_BYTES } from "./protocol";

/** The nonce format: 64 lower-case hex characters (two UUIDv4). */
export const NONCE_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Makes a nonce from a UUID source (`expo-crypto`'s in the app). Null when the
 * source fails: the WebView then gets no bridge at all.
 */
export function createBridgeNonce(randomUUID: () => string): string | null {
  try {
    const nonce = (randomUUID() + randomUUID()).replace(/-/g, "").toLowerCase();
    return NONCE_PATTERN.test(nonce) ? nonce : null;
  } catch {
    return null;
  }
}

/** Base64 length of one full file chunk. */
export const MAX_CHUNK_BASE64_LENGTH = 4 * Math.ceil(LOUEZ_NATIVE_FILE_CHUNK_BYTES / 3);

/**
 * Longest envelope read. A file chunk (~700 KB of base64) plus the message
 * and the envelope around it fits; anything longer is dropped unread.
 */
export const MAX_ENVELOPE_LENGTH = 1_000_000;

const PREFIX = '{"louezNonce":"';
const NONCE_LENGTH = 64;

/**
 * The message inside a valid envelope, otherwise null. The nonce is compared
 * in constant time BEFORE any JSON parsing, so a frame or a hostile script
 * can never make the app parse a large payload.
 */
export function openEnvelope(raw: unknown, expectedNonce: string): string | null {
  if (typeof raw !== "string" || !NONCE_PATTERN.test(expectedNonce)) return null;
  if (raw.length === 0 || raw.length > MAX_ENVELOPE_LENGTH) return null;
  const start = PREFIX.length;
  const end = start + NONCE_LENGTH;
  if (raw.length <= end + 1 || !raw.startsWith(PREFIX) || raw.charCodeAt(end) !== 34) return null;
  if (!constantTimeEqual(raw.slice(start, end), expectedNonce)) return null;

  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return null;
  if (!("louezNonce" in envelope) || !("body" in envelope)) return null;
  const { louezNonce, body } = envelope;
  if (typeof louezNonce !== "string" || typeof body !== "string") return null;
  return constantTimeEqual(louezNonce, expectedNonce) ? body : null;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
