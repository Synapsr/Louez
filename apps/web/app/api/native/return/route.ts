import { type NextRequest, NextResponse } from "next/server";

import { nativeReturnAppUrl, sanitizeNativeReturnPath } from "@/lib/native/native-return";

// [SE-01] Intentionally public: the end of a flow the Louez app ran in a
// system browser session (Stripe Connect onboarding), which carries no
// session cookie. It reads nothing and only redirects to the app's own
// scheme, with a dashboard or onboarding path of this site (anything else
// becomes `/dashboard`), so it can never send a browser off the site.

export function GET(request: NextRequest) {
  const to = sanitizeNativeReturnPath(request.nextUrl.searchParams.get("to"));
  const response = NextResponse.redirect(nativeReturnAppUrl(to), 302);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
