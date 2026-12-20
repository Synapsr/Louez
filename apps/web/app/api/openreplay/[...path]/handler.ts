import { z } from "zod";

import { parseOpenReplayIngestPoint } from "@/lib/openreplay/ingest-point";

/**
 * The tracker's endpoints (@openreplay/tracker 18): its session start, its
 * batches, its canvas images, the tags it watches and its conditional
 * recording rules. Nothing else of the ingest host is reachable through the
 * app. Its analytics module (`v1/sdk/*`) is not enabled here.
 */
const TRACKER_ENDPOINTS = [
  { method: "POST", path: /^v1\/web\/start$/ },
  { method: "POST", path: /^v1\/web\/i$/ },
  { method: "POST", path: /^v1\/web\/images$/ },
  { method: "GET", path: /^v1\/web\/tags$/ },
  { method: "GET", path: /^v1\/web\/conditions\/[\w-]{1,64}$/ },
] as const;

/** Path segments of letters, digits, `_` and `-` only: no dot segment, separator or escape. */
const endpointPathSchema = z.array(z.string().regex(/^[\w-]+$/)).min(1);

/**
 * A batch stays far below this: the tracker flushes at 200 kB and OpenReplay
 * caps its beacons at 1 MB by default. Larger is refused before it is read.
 */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

/** Covers reading the visitor's request and the ingest point's answer. */
const REQUEST_TIMEOUT_MS = 15_000;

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

/** What the tracker reads back. Anything else (HTML, SVG…) is served as inert bytes. */
const SAFE_RESPONSE_TYPES = new Set(["application/json", "text/plain", "application/octet-stream"]);

/**
 * The ingest point's URL for one of the tracker's endpoints, or null when
 * OpenReplay is not configured or the request is not one the tracker sends.
 */
const resolveUpstreamUrl = (
  ingestPoint: string | undefined,
  method: string,
  path: string[],
  search: string,
): URL | null => {
  const ingest = parseOpenReplayIngestPoint(ingestPoint);
  const segments = endpointPathSchema.safeParse(path);
  if (!ingest || !segments.success) {
    return null;
  }

  const endpoint = segments.data.join("/");
  if (!TRACKER_ENDPOINTS.some((known) => known.method === method && known.path.test(endpoint))) {
    return null;
  }

  return new URL(`${ingest.basePath}/${endpoint}${search}`, ingest.origin);
};

type BodyRead = { status: "read"; body: Uint8Array<ArrayBuffer> } | { status: "too-large" };

/**
 * The request's body, read up to `MAX_BODY_BYTES` whatever its
 * `Content-Length` says, or not at all when that header already announces
 * more. Rejects with the signal's reason when it aborts first.
 */
const readBoundedBody = async (request: Request, signal: AbortSignal): Promise<BodyRead> => {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return { status: "too-large" };
  }
  if (!request.body) {
    return { status: "read", body: new Uint8Array() };
  }

  const reader = request.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });

  try {
    const chunks: Uint8Array[] = [];
    let size = 0;

    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        break;
      }

      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        cancel();
        return { status: "too-large" };
      }
      chunks.push(value);
    }

    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { status: "read", body };
  } finally {
    signal.removeEventListener("abort", cancel);
  }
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

/** The answer's type when the tracker can read it as data, `application/octet-stream` otherwise. */
const safeContentType = (value: string | null): string => {
  const mediaType = value?.split(";")[0]?.trim().toLowerCase();
  return value && mediaType && SAFE_RESPONSE_TYPES.has(mediaType)
    ? value
    : "application/octet-stream";
};

const isTimeout = (error: unknown) =>
  error instanceof DOMException && error.name === "TimeoutError";

/**
 * Forwards one of the tracker's requests to the configured ingest point and
 * streams its answer back, status included: the tracker restarts its session
 * on a 401 and retries a failed batch. The answer can never run as a page of
 * the app: inert type, `nosniff` and a sandboxing policy.
 *
 * 404 when OpenReplay is not configured or the request is not the tracker's,
 * 413 past `MAX_BODY_BYTES`, 408 when the visitor's body is not read in time
 * and 504 when the ingest point does not answer in time. Rejects when the
 * ingest point cannot be reached; it never follows a redirect.
 */
export const forwardOpenReplayRequest = async ({
  request,
  path,
  ingestPoint,
  fetchUpstream = fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: {
  request: Request;
  path: string[];
  ingestPoint: string | undefined;
  fetchUpstream?: typeof fetch;
  timeoutMs?: number;
}): Promise<Response> => {
  const target = resolveUpstreamUrl(ingestPoint, request.method, path, new URL(request.url).search);
  if (!target) {
    return new Response(null, { status: 404 });
  }

  // A ref'd timer rather than `AbortSignal.timeout`, whose unref'd timer lets
  // the process exit while a stalled body or upstream is still awaited. It is
  // always cleared once the forward settles, so none outlives the request.
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => {
    controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
  }, timeoutMs);

  try {
    let body: Uint8Array<ArrayBuffer> | undefined;
    if (request.method === "POST") {
      try {
        const read = await readBoundedBody(request, signal);
        if (read.status === "too-large") {
          return new Response(null, { status: 413 });
        }
        body = read.body;
      } catch (error) {
        if (isTimeout(error)) {
          return new Response(null, { status: 408 });
        }
        throw error;
      }
    }

    let upstream: Response;
    try {
      upstream = await fetchUpstream(target, {
        method: request.method,
        headers: forwardedRequestHeaders(request.headers),
        body,
        redirect: "error",
        cache: "no-store",
        signal,
      });
    } catch (error) {
      if (isTimeout(error)) {
        return new Response(null, { status: 504 });
      }
      throw error;
    }

    // fetch has already decoded the body: its encoding and length headers would no longer match.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; sandbox",
        "content-type": safeContentType(upstream.headers.get("content-type")),
        "x-content-type-options": "nosniff",
      },
    });
  } finally {
    clearTimeout(timer);
  }
};
