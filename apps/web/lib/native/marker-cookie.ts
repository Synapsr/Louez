import type { NextRequest, NextResponse } from "next/server";

import { LOUEZ_NATIVE_COOKIE_MAX_AGE } from "@/lib/native/app-context";
import { isNativeAppPagePath } from "@/lib/native/app-pages";
import { LOUEZ_NATIVE_COOKIE, parseLouezAppUserAgent } from "@/lib/native/protocol";
import { isLoopbackHost } from "@/lib/util.host";

/** An answer a shared cache may keep: a cookie on it would reach every later visitor. */
const isPubliclyCached = (response: NextResponse): boolean =>
  (response.headers.get("cache-control") ?? "")
    .split(",")
    .some((directive) => directive.trim().toLowerCase() === "public");

/**
 * Called by the proxy on the app's pages it answers (the dashboard host's,
 * the handoffs): a request carrying the app's User-Agent leaves the HttpOnly
 * marker cookie (its value is the platform), so a later request that lost the
 * suffix (a download, a fetch with its own headers) is still known to come
 * from the app. The cookie lives in the app's own WebView store, never in the
 * phone's browser. Faking it only hides purchases from oneself, so it is no
 * security boundary.
 *
 * Never on an API, a file, a static asset, a storefront or an answer a shared
 * cache may keep: a CDN would hand the cookie to a browser, which would then
 * lose its purchases, its Google sign-in and its tab bar.
 */
export function markNativeAppSession(request: NextRequest, response: NextResponse): void {
  const app = parseLouezAppUserAgent(request.headers.get("user-agent"));
  if (!app) return;
  const { pathname, hostname } = request.nextUrl;
  if (!isNativeAppPagePath(pathname) || pathname.includes(".") || isPubliclyCached(response)) {
    return;
  }
  response.cookies.set(LOUEZ_NATIVE_COOKIE, app.platform, {
    httpOnly: true,
    sameSite: "lax",
    // TLS ends before the app server: the same rule as the proxy's other cookies.
    secure: !isLoopbackHost(hostname),
    path: "/",
    maxAge: LOUEZ_NATIVE_COOKIE_MAX_AGE,
  });
}
