import { cookies } from "next/headers";

import { captureDemoEvent, demoAnalyticsEvents } from "@/lib/demo/demo-analytics";
import { DEMO_COOKIE, parseDemoSessionCookie } from "@/lib/demo/demo-session-cookie";
import { leaveDemo } from "@/lib/demo/leave-demo";

/**
 * « Créer ma boutique gratuitement » from a demo store: counts the click
 * (`demo_signup_clicked`), signs the visitor out of the demo account and
 * sends them to the sign-up, where their own account starts empty. The demo
 * store stays until it expires.
 */
export async function GET(request: Request) {
  const cookieStore = await cookies();
  const demo = parseDemoSessionCookie(cookieStore.get(DEMO_COOKIE)?.value);

  if (demo) {
    await captureDemoEvent({
      event: demoAnalyticsEvents.signupClicked,
      vertical: demo.vertical,
      visitorId: demo.visitorId,
      headers: request.headers,
      properties: {
        from:
          new URL(request.url).searchParams.get("from") === "storefront"
            ? "storefront"
            : "dashboard",
      },
    });
  }

  return leaveDemo(request, "/signup");
}
