import type { NextRequest, NextResponse } from "next/server";

import { LOUEZ_NATIVE_COOKIE_MAX_AGE } from "@/lib/native/app-context";
import { LOUEZ_NATIVE_COOKIE, parseLouezAppUserAgent } from "@/lib/native/protocol";

/**
 * Called by the proxy on every page it answers: a request carrying the app's
 * User-Agent leaves the HttpOnly marker cookie (its value is the platform), so
 * a later request that lost the suffix (a download, a fetch with its own
 * headers) is still known to come from the app. The cookie lives in the
 * app's own WebView store, never in the phone's browser. Faking it only hides
 * purchases from oneself, so it is no security boundary.
 */
export function markNativeAppSession(request: NextRequest, response: NextResponse): void {
  const app = parseLouezAppUserAgent(request.headers.get("user-agent"));
  if (!app) return;
  response.cookies.set(LOUEZ_NATIVE_COOKIE, app.platform, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: LOUEZ_NATIVE_COOKIE_MAX_AGE,
  });
}
