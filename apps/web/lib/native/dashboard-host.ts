import { z } from "zod";

import { env } from "@/env";
import { isLoopbackHost } from "@/lib/util.host";

/** The dashboard's own hostname: `app.<domain>` on a platform, the app URL's host otherwise. */
function dashboardHostname(): string | undefined {
  const domain = env.NEXT_PUBLIC_APP_DOMAIN?.toLowerCase().replace(/:\d+$/, "");
  if (env.LOUEZ_MODE === "platform" && domain && !isLoopbackHost(domain)) {
    return `${env.NEXT_PUBLIC_DASHBOARD_SUBDOMAIN || "app"}.${domain}`.toLowerCase();
  }
  return URL.parse(env.NEXT_PUBLIC_APP_URL)?.hostname;
}

const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .transform((host) => host.replace(/:\d+$/, ""));

/**
 * Whether a request reached the exact dashboard host: its Host, and its
 * X-Forwarded-Host when a proxy sent one. The proxy passes APIs and dotted
 * paths through on every host, so a route meant for the app checks it itself.
 */
export function isDashboardHostRequest(request: Request): boolean {
  const dashboard = dashboardHostname();
  const host = hostname.safeParse(request.headers.get("host"));
  const forwarded = request.headers.get("x-forwarded-host");
  return (
    Boolean(dashboard) &&
    host.data === dashboard &&
    (forwarded === null || hostname.safeParse(forwarded).data === dashboard)
  );
}
