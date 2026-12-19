import { LOUEZ_NATIVE_RETURN_PATH, LOUEZ_NATIVE_RETURN_URL_PREFIX } from "./protocol";

/**
 * The way back from a flow the Louez app runs in a system browser session
 * (Stripe Connect onboarding): the flow returns to
 * `${origin}/api/native/return?to=<path>`, which sends the browser to
 * `louez://native-return?to=<path>`; the session ends there and the app opens
 * `<path>` in its WebView.
 */

/** Where a return may lead: the dashboard and the onboarding, nothing else. */
const NATIVE_RETURN_ROOTS = ["/dashboard", "/onboarding"];
const FALLBACK_PATH = "/dashboard";

const isUnderRoot = (pathname: string) =>
  NATIVE_RETURN_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));

/** A dot, slash or backslash as `%2e`, `%2f` or `%5c`: the app may decode it into a step out. */
const ENCODED_SEPARATOR = /%(?:2e|2f|5c)/i;

/**
 * The page a return opens: `to` when it is a path of this site under the
 * dashboard or the onboarding (with its query), `/dashboard` for anything
 * else, so the route never redirects off the site. Its path may not hide a
 * dot, slash or backslash behind percent-encoding; its query may.
 */
export function sanitizeNativeReturnPath(to: string | null | undefined): string {
  if (!to || !to.startsWith("/") || to.startsWith("//") || to.includes("\\")) {
    return FALLBACK_PATH;
  }
  if (ENCODED_SEPARATOR.test(to.split(/[?#]/, 1)[0] ?? "")) return FALLBACK_PATH;
  const base = "https://louez.invalid";
  let url: URL;
  try {
    url = new URL(to, base);
  } catch {
    return FALLBACK_PATH;
  }
  if (url.origin !== base || !isUnderRoot(url.pathname)) return FALLBACK_PATH;
  return `${url.pathname}${url.search}`;
}

/** The URL a browser session is given to come back to the app, on `origin` (the dashboard's). */
export function nativeReturnUrl(origin: string, path: string): string {
  const url = new URL(LOUEZ_NATIVE_RETURN_PATH, origin);
  url.searchParams.set("to", path);
  return url.toString();
}

/** The app's own URL that ends the browser session and opens `path`. */
export function nativeReturnAppUrl(path: string): string {
  return `${LOUEZ_NATIVE_RETURN_URL_PREFIX}?to=${encodeURIComponent(path)}`;
}
