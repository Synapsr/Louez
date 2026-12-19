import { NextResponse } from "next/server";

import { env } from "@/env";
import { ACTIVE_STORE_COOKIE } from "@/lib/active-store-cookie";
import { authInstance } from "@/lib/auth";

import { DEMO_COOKIE, isDemoOwnerEmail } from "./constants";

/** Leave the temporary session without deleting its store or signing out a real owner. */
export async function leaveDemo(request: Request, destination: "/login" | "/signup") {
  const response = NextResponse.redirect(
    new URL(destination, env.NEXT_PUBLIC_APP_URL),
    request.method === "POST" ? 303 : 307,
  );
  response.headers.set("Cache-Control", "no-store");
  const session = await authInstance.api.getSession({ headers: request.headers });
  response.cookies.delete(DEMO_COOKIE);
  if (session && isDemoOwnerEmail(session.user.email)) {
    response.cookies.delete(ACTIVE_STORE_COOKIE);
    const signedOut = await authInstance.api.signOut({
      headers: request.headers,
      asResponse: true,
    });
    // Appended last: `response.cookies` rewrites the Set-Cookie header it manages.
    for (const cookie of signedOut.headers.getSetCookie())
      response.headers.append("set-cookie", cookie);
  }
  return response;
}
