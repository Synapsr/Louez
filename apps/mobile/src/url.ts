/**
 * A small URL reader with the same behaviour under Node (tests) and Hermes
 * (the app), where `URL` differs in edge cases. Pure: no React Native import.
 *
 * It is strict where a browser is lenient: an http(s) address a browser would
 * read differently from a plain reading (a backslash, a control character,
 * user info, a percent-encoded or non-ASCII host, missing slashes) is refused
 * outright, so a host check can never be fooled by one.
 */

export interface ParsedUrl {
  /** Lower-case, without the colon: `https`, `mailto`… */
  scheme: string;
  /** Lower-case host with its port (none when it is the scheme's default), without user info. Empty for `mailto:` and co. */
  host: string;
  /** Host without the port and without a trailing dot, for comparisons with a list of hosts. */
  hostname: string;
  /** `https://app.louez.io`, or empty when the URL has no host. */
  origin: string;
  /** Path as written (`/` when empty). */
  path: string;
  /** Query and hash, as written (`?a=1#x`), or empty. */
  rest: string;
}

const URL_PATTERN = /^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(.*)$/i;
// oxlint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const WEB_SCHEMES: ReadonlySet<string> = new Set(["http", "https"]);
const DEFAULT_PORTS: Readonly<Record<string, string>> = { http: "80", https: "443" };
/** Letters, digits, hyphens and underscores in dot-separated labels, one trailing dot allowed. */
const DNS_HOSTNAME = /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?$/;
const IPV6_HOSTNAME = /^\[[0-9a-f:.]+\]$/;

export function parseUrl(url: string): ParsedUrl | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (CONTROL.test(trimmed)) return null;
  const match = URL_PATTERN.exec(trimmed);
  if (!match) return null;
  const scheme = (match[1] ?? "").toLowerCase();
  const authority = (match[2] ?? "").toLowerCase();
  const path = match[3] || "/";
  const rest = match[4] ?? "";

  if (WEB_SCHEMES.has(scheme)) {
    // A browser reads `\` as `/`, takes the host after the last `@`, and
    // accepts `https:host` or `https:///host`: none of that is ever ours.
    if (trimmed.includes("\\") || match[2] === undefined || authority.includes("@")) return null;
    const server = readServer(scheme, authority);
    if (!server) return null;
    return {
      scheme,
      host: server.host,
      hostname: server.hostname,
      origin: `${scheme}://${server.host}`,
      path,
      rest,
    };
  }

  const host = authority.slice(authority.lastIndexOf("@") + 1);
  return {
    scheme,
    host,
    hostname: host.replace(/:\d*$/, "").replace(/\.$/, ""),
    origin: host ? `${scheme}://${host}` : "",
    path,
    rest,
  };
}

/** The host and port of an http(s) authority, normalized, or null when it is not a plain one. */
function readServer(scheme: string, authority: string): { host: string; hostname: string } | null {
  const portAt = authority.startsWith("[")
    ? authority.indexOf("]:") + 1 || -1
    : authority.lastIndexOf(":");
  const name = portAt === -1 ? authority : authority.slice(0, portAt);
  const portText = portAt === -1 ? "" : authority.slice(portAt + 1);
  if (!name || (!DNS_HOSTNAME.test(name) && !IPV6_HOSTNAME.test(name))) return null;
  if (portText && !/^\d{1,5}$/.test(portText)) return null;
  const port = portText ? Number(portText) : null;
  if (port !== null && port > 65_535) return null;
  const portSuffix =
    port === null || String(port) === DEFAULT_PORTS[scheme] ? "" : `:${String(port)}`;
  return { host: `${name}${portSuffix}`, hostname: name.replace(/\.$/, "") };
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
