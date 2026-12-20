import { z } from "zod";

import { parseOpenReplayIngestPoint } from "@/lib/openreplay/ingest-point";

/**
 * The request headers OpenReplay reads, and only those. The visitor's cookies,
 * the app's host and any hop-by-hop header never leave the app.
 */
const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "content-encoding",
  "content-type",
  "user-agent",
  // The kind of batch (player, assets, devtools, analytics) the tracker's worker posts.
  "datatype",
  // The visitor's address, which OpenReplay geolocates as it would a direct request.
  "x-forwarded-for",
  "x-real-ip",
];

/**
 * OpenReplay's own session token, which the tracker sends as a Bearer token on
 * its batches, tags, conditions and images. Any other scheme (the Basic
 * credentials a browser adds by itself, for one) is dropped.
 */
const OPENREPLAY_AUTHORIZATION = /^Bearer [\w.~+/=-]+$/;

/**
 * The segments of one of the tracker's endpoints (`v1`, `web`, `i`, a project
 * id): no dot segment, separator, escape sequence, whitespace or control
 * character.
 */
const endpointPathSchema = z.array(z.string().regex(/^[\w~-][\w.~-]*$/)).min(1);

const UPSTREAM_TIMEOUT_MS = 15_000;

/**
 * The ingest point's URL for the requested endpoint, or null when OpenReplay
 * is not configured or the path is not one of its endpoints. The URL always
 * stays under the configured base path.
 */
const resolveUpstreamUrl = (
  ingestPoint: string | undefined,
  path: string[],
  search: string,
): URL | null => {
  const ingest = parseOpenReplayIngestPoint(ingestPoint);
  const endpoint = endpointPathSchema.safeParse(path);
  if (!ingest || !endpoint.success) {
    return null;
  }

  const url = new URL(`${ingest.basePath}/${endpoint.data.join("/")}${search}`, ingest.origin);
  if (url.origin !== ingest.origin || !url.pathname.startsWith(`${ingest.basePath}/`)) {
    return null;
  }

  return url;
};

const forwardedRequestHeaders = (incoming: Headers): Headers => {
  const headers = new Headers();

  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = incoming.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }

  const authorization = incoming.get("authorization");
  if (authorization !== null && OPENREPLAY_AUTHORIZATION.test(authorization)) {
    headers.set("authorization", authorization);
  }

  return headers;
};

/**
 * Forwards one of the tracker's requests to the configured ingest point and
 * streams its answer back, status included: the tracker restarts its session
 * on a 401 and retries a failed batch. 404 when OpenReplay is not configured
 * or the path is not an endpoint's. Rejects when the ingest point cannot be
 * reached; it never follows a redirect.
 */
export const forwardOpenReplayRequest = async ({
  request,
  path,
  ingestPoint,
  fetchUpstream = fetch,
}: {
  request: Request;
  path: string[];
  ingestPoint: string | undefined;
  fetchUpstream?: typeof fetch;
}): Promise<Response> => {
  const target = resolveUpstreamUrl(ingestPoint, path, new URL(request.url).search);
  if (!target) {
    return new Response(null, { status: 404 });
  }

  const upstream = await fetchUpstream(target, {
    method: request.method,
    headers: forwardedRequestHeaders(request.headers),
    body: request.method === "GET" ? undefined : await request.arrayBuffer(),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  // fetch has already decoded the body: its encoding and length headers would no longer match.
  const contentType = upstream.headers.get("content-type");
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "cache-control": "no-store",
      ...(contentType ? { "content-type": contentType } : {}),
    },
  });
};
