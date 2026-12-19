/**
 * A small URL reader with the same behaviour under Node (tests) and Hermes
 * (the app), where `URL` differs in edge cases. Pure: no React Native import.
 */

export interface ParsedUrl {
  /** Lower-case, without the colon: `https`, `mailto`… */
  scheme: string;
  /** Lower-case host with its port, without user info. Empty for `mailto:` and co. */
  host: string;
  /** Host without the port. */
  hostname: string;
  /** `https://app.louez.io`, or empty when the URL has no host. */
  origin: string;
  /** Path as written (`/` when empty). */
  path: string;
  /** Query and hash, as written (`?a=1#x`), or empty. */
  rest: string;
}

const URL_PATTERN = /^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(.*)$/i;

export function parseUrl(url: string): ParsedUrl | null {
  if (typeof url !== "string") return null;
  const match = URL_PATTERN.exec(url.trim());
  if (!match) return null;
  const scheme = (match[1] ?? "").toLowerCase();
  const host = (match[2] ?? "").toLowerCase().replace(/^[^@]*@/, "");
  return {
    scheme,
    host,
    hostname: host.replace(/:\d+$/, ""),
    origin: host ? `${scheme}://${host}` : "",
    path: match[3] || "/",
    rest: match[4] ?? "",
  };
}

/** `/dashboard/` → `/dashboard`; `/` stays `/`. */
export function normalizePath(path: string): string {
  if (!path || path === "/") return "/";
  const trimmed = path.replace(/\/+$/, "");
  return trimmed || "/";
}

/** Path part of a page address (`/dashboard/x?y#z` → `/dashboard/x`). */
export function pathOf(page: string): string {
  return normalizePath(page.split(/[?#]/)[0] ?? "/");
}

/** Reads one query parameter from `?a=1&b=2` (first match, decoded), or null. */
export function queryParam(rest: string, name: string): string | null {
  const query = rest.startsWith("?") ? rest.slice(1).split("#")[0] : "";
  if (!query) return null;
  for (const part of query.split("&")) {
    const index = part.indexOf("=");
    const key = index === -1 ? part : part.slice(0, index);
    if (safeDecode(key) !== name) continue;
    return index === -1 ? "" : safeDecode(part.slice(index + 1).replace(/\+/g, " "));
  }
  return null;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
