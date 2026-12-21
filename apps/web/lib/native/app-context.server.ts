import { cookies, headers } from "next/headers";
import { cache } from "react";

import { type NativeAppContext, resolveNativeAppContext } from "@/lib/native/app-context";
import { LOUEZ_NATIVE_COOKIE } from "@/lib/native/protocol";

/**
 * The native app context of the current request. Reads the request, so only
 * call it where the route is already dynamic (the root layout is).
 */
export const getNativeAppContext = cache(async (): Promise<NativeAppContext> => {
  const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);
  return resolveNativeAppContext({
    userAgent: requestHeaders.get("user-agent"),
    markerCookie: cookieStore.get(LOUEZ_NATIVE_COOKIE)?.value,
  });
});

/** True when the request comes from the app (User-Agent or marker cookie). Never throws. */
export async function isNativeAppRequest(): Promise<boolean> {
  try {
    return (await getNativeAppContext()).isNativeApp;
  } catch {
    // Outside a request (scripts, tests): not the app.
    return false;
  }
}
