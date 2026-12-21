import { nativeAppContextFromHeaders } from "@/lib/native/app-context";

/** What tells the app from a browser: its User-Agent, or the marker cookie. */
const APP_MODE_REQUEST_HEADERS = ["User-Agent", "Cookie"];

const appendVary = (headers: Headers, names: readonly string[]) => {
  const current = (headers.get("vary") ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (current.includes("*")) return;
  const known = new Set(current.map((name) => name.toLowerCase()));
  const missing = names.filter((name) => !known.has(name.toLowerCase()));
  if (missing.length > 0) headers.set("Vary", [...current, ...missing].join(", "));
};

/**
 * Every page the proxy answers (HTML or React Server Components) is rendered
 * for a browser or for the Louez app: the root layout reads which from the
 * request. No cache may hand one to the other: a browser would lose its
 * purchases and its tab bar, the app would show them. So every page answer
 * varies on the User-Agent and the cookies, and the app's own answers are
 * never stored by a cache, whatever the route asked for.
 */
export function applyNativeAppCachePolicy(
  request: { headers: Headers },
  response: { headers: Headers },
): void {
  appendVary(response.headers, APP_MODE_REQUEST_HEADERS);
  if (nativeAppContextFromHeaders(request.headers).isNativeApp) {
    response.headers.set("Cache-Control", "private, no-store");
  }
}
