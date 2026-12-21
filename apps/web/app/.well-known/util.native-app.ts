import { z } from "zod";

import { isDashboardHostRequest } from "@/lib/native/dashboard-host";
import { NATIVE_LINK_PATHS } from "@/lib/native/protocol";

export function associationList(item: z.ZodString) {
  return z
    .string()
    .transform((value) => value.split(",").map((entry) => entry.trim()))
    .pipe(z.array(item).min(1))
    .transform((values) => [...new Set(values)]);
}

// The proxy passes dotted paths through on every host. An association grants
// credential access, so only the exact dashboard host may publish one.
export function nativeAssociation(request: Request, document: unknown): Response {
  if (!document || !isDashboardHostRequest(request)) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(document, {
    headers: { "Cache-Control": "public, max-age=3600", Vary: "Host, X-Forwarded-Host" },
  });
}

/** The universal links of the app: each page of `NATIVE_LINK_PATHS`, and its sub-pages. */
export function nativeLinkComponents(): { "/": string }[] {
  return NATIVE_LINK_PATHS.flatMap((root) => [{ "/": root }, { "/": `${root}/*` }]);
}
