import { z } from "zod";

import { env } from "@/env";
import { isLoopbackHost } from "@/lib/util.host";

export function associationList(item: z.ZodString) {
  return z
    .string()
    .transform((value) => value.split(",").map((entry) => entry.trim()))
    .pipe(z.array(item).min(1))
    .transform((values) => [...new Set(values)]);
}

function dashboardHostname() {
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

// The proxy passes dotted paths through on every host. An association grants
// credential access, so only the exact dashboard host may publish one.
export function nativeAssociation(request: Request, document: unknown): Response {
  const dashboard = dashboardHostname();
  const host = hostname.safeParse(request.headers.get("host"));
  const forwarded = request.headers.get("x-forwarded-host");
  if (
    !document ||
    !dashboard ||
    host.data !== dashboard ||
    (forwarded !== null && hostname.safeParse(forwarded).data !== dashboard)
  ) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(document, {
    headers: { "Cache-Control": "public, max-age=3600", Vary: "Host, X-Forwarded-Host" },
  });
}
