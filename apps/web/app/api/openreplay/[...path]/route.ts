import type { NextRequest } from "next/server";

import { env } from "@/env";
import { useLogger, withEvlog } from "@/lib/evlog";

import { forwardOpenReplayRequest } from "./handler";

/**
 * The OpenReplay tracker's requests, sent to the page's own origin (dashboard,
 * sign-in or storefront host) and forwarded to the configured ingest point.
 * Public like the ingest point itself: it carries no app credential, and it
 * reaches the tracker's endpoints of that ingest point only.
 */
const handle = async (request: NextRequest, context: RouteContext<"/api/openreplay/[...path]">) => {
  const { path } = await context.params;

  try {
    return await forwardOpenReplayRequest({
      request,
      path,
      ingestPoint: env.NEXT_PUBLIC_OPENREPLAY_INGEST_POINT,
    });
  } catch (error) {
    useLogger().error(
      error instanceof Error ? error : new Error("OpenReplay ingest point unreachable"),
    );
    return new Response(null, { status: 502 });
  }
};

export const GET = withEvlog(handle);
export const POST = withEvlog(handle);
