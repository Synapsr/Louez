import { type NextRequest, NextResponse } from "next/server";

import {
  ONBOARDING_REPLAY_COOKIE,
  ONBOARDING_REPLAY_MAX_AGE_S,
  isOnboardingReplayAvailable,
} from "@/lib/onboarding/onboarding-replay";
import { switchActiveStore } from "@/lib/store-context";

/**
 * Development only: opens the onboarding again on `?store=` (made the active store
 * first), every step shown. The store switcher's dev row links here.
 */
export async function GET(request: NextRequest) {
  if (!isOnboardingReplayAvailable()) {
    return new NextResponse(null, { status: 404 });
  }

  const storeId = request.nextUrl.searchParams.get("store");
  if (storeId) {
    const result = await switchActiveStore(storeId);
    if (!result.success) return new NextResponse(null, { status: 403 });
  }

  const response = NextResponse.redirect(new URL("/onboarding", request.url));
  response.cookies.set(ONBOARDING_REPLAY_COOKIE, "1", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: ONBOARDING_REPLAY_MAX_AGE_S,
  });
  return response;
}
