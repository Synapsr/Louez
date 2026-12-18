/**
 * Checks for the attribution values a browser hands the app (the louez.io site's
 * cookie, the query of a link from the site): none of them is trusted. Edge-safe on
 * purpose: the proxy imports this module through `site-ref.ts`, so it stays free of
 * `next/headers`, the database and any Node built-in.
 */

/** Longest value kept: utm values, click ids and site paths are far shorter. */
export const MAX_ATTRIBUTION_VALUE_LENGTH = 255;

const PRINTABLE = /^[\x20-\x7E -￿]+$/;

/**
 * An e-mail address, as typed or percent-encoded once or twice (`jane%40example.com`):
 * the one personal value a url carries by mistake that a filter can tell.
 */
function looksLikeAnAddress(value: string): boolean {
  let current = value;
  for (let pass = 0; pass < 3; pass += 1) {
    if (current.includes("@") || /\(at\)|\[at\]/i.test(current)) return true;
    let next: string;
    try {
      next = decodeURIComponent(current.replace(/\+/g, " "));
    } catch {
      return /%40/i.test(current);
    }
    if (next === current) return false;
    current = next;
  }
  return /%40/i.test(current) || current.includes("@");
}

/** A printable value of at most 255 characters that holds no e-mail address, trimmed. */
export function cleanAttributionText(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_ATTRIBUTION_VALUE_LENGTH) return undefined;
  if (!PRINTABLE.test(value) || looksLikeAnAddress(value)) return undefined;
  return value;
}

/** A site path: the path only, since a query or a fragment may hold anything. */
export function cleanAttributionPath(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const path = raw.trim().split(/[?#]/)[0] ?? "";
  return path.startsWith("/") ? cleanAttributionText(path) : undefined;
}

/** The raw value of `name` in a Cookie header, or undefined. */
export function readCookie(header: string | null | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}
