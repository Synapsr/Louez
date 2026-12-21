import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { forwardOpenReplayRequest } from "./handler";

// The tracker's requests reach the configured ingest point through the app:
// same endpoint, body and status, none of the app's cookies or credentials,
// never another server, path or method than the tracker's, a bounded body and
// a bounded wait, and an answer that cannot run as one of the app's pages.

const INGEST_POINT = "https://replay.example.com/ingest";

type UpstreamCall = { url: string; init: RequestInit | undefined };

const createUpstream = (respond: () => Response | Promise<Response> = () => new Response()) => {
  const calls: UpstreamCall[] = [];
  const fetchUpstream: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return respond();
  };
  return { calls, fetchUpstream };
};

const MAX_BODY_BYTES = 5 * 1024 * 1024;

const forward = (
  path: string[],
  {
    ingestPoint = INGEST_POINT,
    request = new Request(`https://app.example.com/api/openreplay/${path.join("/")}`, {
      method: "POST",
      body: "{}",
    }),
    upstream = createUpstream(),
    timeoutMs,
  }: {
    ingestPoint?: string;
    request?: Request;
    upstream?: ReturnType<typeof createUpstream>;
    timeoutMs?: number;
  } = {},
) =>
  forwardOpenReplayRequest({
    request,
    path,
    ingestPoint,
    fetchUpstream: upstream.fetchUpstream,
    timeoutMs,
  });

/** A body streamed as a chunked upload sends it, `Content-Length` header optional. */
const streamedRequest = (stream: ReadableStream<Uint8Array>, headers?: HeadersInit) => {
  // Node needs `duplex` for a stream body; the DOM's RequestInit does not declare it.
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    body: stream,
    headers,
    duplex: "half",
  };
  return new Request("https://app.example.com/api/openreplay/v1/web/i", init);
};

const forwardedHeaders = (call: UpstreamCall | undefined) => new Headers(call?.init?.headers);

describe("OpenReplay ingest proxy", () => {
  test("answers 404, and sends nothing, while the ingest point is unset or unusable", async () => {
    for (const ingestPoint of [
      undefined,
      "",
      "not a url",
      "ftp://replay.example.com/ingest",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "https://user:secret@replay.example.com/ingest",
      "https://replay.example.com/ingest?token=1",
      "https://replay.example.com/ingest#start",
    ]) {
      const upstream = createUpstream();
      const response = await forwardOpenReplayRequest({
        request: new Request("https://app.example.com/api/openreplay/v1/web/start", {
          method: "POST",
          body: "{}",
        }),
        path: ["v1", "web", "start"],
        ingestPoint,
        fetchUpstream: upstream.fetchUpstream,
      });

      assert.equal(response.status, 404, String(ingestPoint));
      assert.equal(upstream.calls.length, 0, String(ingestPoint));
    }
  });

  test("forwards a GET to the same endpoint under the ingest point, query included", async () => {
    const upstream = createUpstream(() => Response.json({ tags: [] }));
    const response = await forward(["v1", "web", "tags"], {
      request: new Request("https://shop.example.com/api/openreplay/v1/web/tags?batch=1_2"),
      upstream,
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { tags: [] });
    assert.equal(upstream.calls.length, 1);
    assert.equal(upstream.calls[0]?.url, "https://replay.example.com/ingest/v1/web/tags?batch=1_2");
    assert.equal(upstream.calls[0]?.init?.method, "GET");
    assert.equal(upstream.calls[0]?.init?.body, undefined);
    assert.equal(upstream.calls[0]?.init?.redirect, "error");
  });

  test("forwards a POST's body as is, compressed batches included", async () => {
    const batch = new Uint8Array([31, 139, 8, 0, 1, 2, 3]);
    const upstream = createUpstream(() => new Response(null, { status: 200 }));
    await forward(["v1", "web", "i"], {
      request: new Request("https://app.example.com/api/openreplay/v1/web/i?batch=1_1", {
        method: "POST",
        body: batch,
        headers: { "content-encoding": "gzip", datatype: "player" },
      }),
      upstream,
    });

    const call = upstream.calls[0];
    assert.equal(call?.url, "https://replay.example.com/ingest/v1/web/i?batch=1_1");
    assert.equal(call?.init?.method, "POST");
    assert.ok(call?.init?.body instanceof Uint8Array);
    assert.deepEqual(call.init.body, batch);
    assert.equal(forwardedHeaders(call).get("content-encoding"), "gzip");
    assert.equal(forwardedHeaders(call).get("datatype"), "player");
  });

  test("never forwards the visitor's cookies, the app's host or a hop-by-hop header", async () => {
    const upstream = createUpstream();
    await forward(["v1", "web", "start"], {
      request: new Request("https://app.example.com/api/openreplay/v1/web/start", {
        method: "POST",
        body: "{}",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "user-agent": "Browser/1.0",
          "x-forwarded-for": "203.0.113.7",
          cookie: "better-auth.session_token=secret; louez_active_store=store_1",
          host: "app.example.com",
          origin: "https://app.example.com",
          referer: "https://app.example.com/dashboard",
          connection: "keep-alive",
          "keep-alive": "timeout=5",
          "proxy-authorization": "Basic c2VjcmV0",
          te: "trailers",
          upgrade: "websocket",
          "x-store-slug": "forged",
        },
      }),
      upstream,
    });

    assert.deepEqual(Object.fromEntries(forwardedHeaders(upstream.calls[0])), {
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "Browser/1.0",
      "x-forwarded-for": "203.0.113.7",
    });
  });

  test("forwards OpenReplay's own Bearer token and drops any other authorization", async () => {
    const authorizationOf = async (authorization: string) => {
      const upstream = createUpstream();
      await forward(["v1", "web", "conditions", "3"], {
        request: new Request("https://app.example.com/api/openreplay/v1/web/conditions/3", {
          headers: { authorization },
        }),
        upstream,
      });
      return forwardedHeaders(upstream.calls[0]).get("authorization");
    };

    assert.equal(
      await authorizationOf("Bearer eyJhbGci.eyJzZXNz.c2ln-_"),
      "Bearer eyJhbGci.eyJzZXNz.c2ln-_",
    );
    assert.equal(await authorizationOf("Basic dXNlcjpzZWNyZXQ="), null);
    assert.equal(await authorizationOf("Bearer "), null);
    assert.equal(await authorizationOf("Bearer token, Basic dXNlcjpzZWNyZXQ="), null);
  });

  test("refuses, without sending anything, a path that is not one of the tracker's endpoints", async () => {
    for (const path of [
      [],
      [""],
      ["."],
      [".."],
      ["..", "admin"],
      ["v1", "..", "..", "admin"],
      ["%2e%2e", "admin"],
      ["%252e%252e"],
      ["v1", "web%2Fstart"],
      ["v1/../../admin"],
      ["v1\\..\\admin"],
      [".env"],
      ["v1", "web", "start\u0000"],
      ["v1", "web", "start\n"],
      ["v1", "web start"],
      ["@evil.example.com"],
      ["https:", "", "evil.example.com"],
    ]) {
      const upstream = createUpstream();
      const response = await forward(path, { upstream });

      assert.equal(response.status, 404, JSON.stringify(path));
      assert.equal(upstream.calls.length, 0, JSON.stringify(path));
    }
  });

  test("forwards only the tracker's own requests, each with its method", async () => {
    for (const [method, path] of [
      ["POST", "v1/web/start"],
      ["POST", "v1/web/i"],
      ["POST", "v1/web/images"],
      ["GET", "v1/web/tags"],
      ["GET", "v1/web/conditions/3"],
      ["GET", "v1/web/conditions/a1b2-c3_d4"],
    ] as const) {
      const upstream = createUpstream();
      const response = await forward(path.split("/"), {
        request: new Request(`https://app.example.com/api/openreplay/${path}`, {
          method,
          body: method === "POST" ? "{}" : undefined,
        }),
        upstream,
      });

      assert.equal(response.status, 200, `${method} ${path}`);
      assert.equal(upstream.calls[0]?.url, `${INGEST_POINT}/${path}`, `${method} ${path}`);
    }

    for (const [method, path] of [
      ["GET", "v1/web/start"],
      ["GET", "v1/web/i"],
      ["POST", "v1/web/tags"],
      ["POST", "v1/web/conditions/3"],
      ["PUT", "v1/web/start"],
      ["DELETE", "v1/web/i"],
      ["HEAD", "v1/web/tags"],
      ["GET", "v1/web/conditions"],
      ["GET", "v1/web/conditions/3/4"],
      ["GET", `v1/web/conditions/${"1".repeat(65)}`],
      ["POST", "v1/web/start/extra"],
      ["POST", "v1/web/not-started"],
      ["POST", "v1/sdk/start"],
      ["POST", "v1/sdk/i"],
      ["GET", "v1/web"],
      ["GET", "api/projects"],
      ["GET", "not-an-endpoint"],
    ] as const) {
      const upstream = createUpstream();
      const response = await forward(path.split("/"), {
        request: new Request(`https://app.example.com/api/openreplay/${path}`, {
          method,
          body: method === "GET" || method === "HEAD" ? undefined : "{}",
        }),
        upstream,
      });

      assert.equal(response.status, 404, `${method} ${path}`);
      assert.equal(upstream.calls.length, 0, `${method} ${path}`);
    }
  });

  test("forwards a body up to 5 MiB", async () => {
    const upstream = createUpstream();
    const response = await forward(["v1", "web", "i"], {
      request: new Request("https://app.example.com/api/openreplay/v1/web/i", {
        method: "POST",
        body: new Uint8Array(MAX_BODY_BYTES),
      }),
      upstream,
    });

    assert.equal(response.status, 200);
    assert.ok(upstream.calls[0]?.init?.body instanceof Uint8Array);
    assert.equal(upstream.calls[0].init.body.byteLength, MAX_BODY_BYTES);
  });

  test("answers 413, unread and unsent, when Content-Length announces more than 5 MiB", async () => {
    const request = streamedRequest(
      new ReadableStream({ start: (controller) => controller.close() }),
      {
        "content-length": String(MAX_BODY_BYTES + 1),
      },
    );
    const upstream = createUpstream();
    const response = await forward(["v1", "web", "i"], { request, upstream });

    assert.equal(response.status, 413);
    assert.equal(request.bodyUsed, false);
    assert.equal(upstream.calls.length, 0);
  });

  test("answers 413, and stops reading, once a body sent without Content-Length passes 5 MiB", async () => {
    let read = 0;
    let cancelled = false;
    const upstream = createUpstream();
    const response = await forward(["v1", "web", "i"], {
      request: streamedRequest(
        new ReadableStream({
          pull(controller) {
            read += 1024 * 1024;
            controller.enqueue(new Uint8Array(1024 * 1024));
          },
          cancel() {
            cancelled = true;
          },
        }),
      ),
      upstream,
    });

    assert.equal(response.status, 413);
    assert.equal(cancelled, true);
    assert.ok(read <= MAX_BODY_BYTES + 2 * 1024 * 1024, `read ${read} bytes`);
    assert.equal(upstream.calls.length, 0);
  });

  test("answers 408, and sends nothing, when the body does not arrive in time", async () => {
    let cancelled = false;
    const upstream = createUpstream();
    const response = await forward(["v1", "web", "i"], {
      request: streamedRequest(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([1, 2, 3]));
          },
          cancel() {
            cancelled = true;
          },
        }),
      ),
      upstream,
      timeoutMs: 20,
    });

    assert.equal(response.status, 408);
    assert.equal(cancelled, true);
    assert.equal(upstream.calls.length, 0);
  });

  test("answers 504 when the ingest point does not answer within the same deadline", async () => {
    let aborted = false;
    const upstream = {
      calls: [],
      fetchUpstream: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(init.signal?.reason);
          });
        }),
    } satisfies ReturnType<typeof createUpstream>;
    const response = await forward(["v1", "web", "start"], { upstream, timeoutMs: 20 });

    assert.equal(response.status, 504);
    assert.equal(aborted, true);
  });

  test("stays under the ingest point's base path, whatever its trailing slash", async () => {
    for (const [ingestPoint, expected] of [
      ["https://replay.example.com/ingest/", "https://replay.example.com/ingest/v1/web/start"],
      [
        "https://example.org/tools/openreplay/ingest",
        "https://example.org/tools/openreplay/ingest/v1/web/start",
      ],
      ["https://ingest.example.org", "https://ingest.example.org/v1/web/start"],
      ["https://api.openreplay.com/ingest", "https://api.openreplay.com/ingest/v1/web/start"],
    ] as const) {
      const upstream = createUpstream();
      await forward(["v1", "web", "start"], { ingestPoint, upstream });

      assert.equal(upstream.calls[0]?.url, expected);
    }
  });

  test("hands the ingest point's error statuses back, so the tracker restarts or retries", async () => {
    for (const status of [400, 401, 403, 413, 500, 503]) {
      const upstream = createUpstream(() => Response.json({ error: "token expired" }, { status }));
      const response = await forward(["v1", "web", "i"], { upstream });

      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), { error: "token expired" });
    }
  });

  test("streams the answer back with its type only: no cookie, encoding or caching, nothing active", async () => {
    const upstream = createUpstream(
      () =>
        new Response('{"token":"t"}', {
          headers: {
            "content-type": "application/json",
            "content-encoding": "gzip",
            "content-length": "999",
            "set-cookie": "tracker=1",
            "cache-control": "public, max-age=3600",
          },
        }),
    );
    const response = await forward(["v1", "web", "start"], { upstream });

    assert.deepEqual(Object.fromEntries(response.headers), {
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; sandbox",
      "content-type": "application/json",
      "x-content-type-options": "nosniff",
    });
    assert.equal(await response.text(), '{"token":"t"}');
  });

  test("serves any answer but JSON, text or bytes as inert bytes", async () => {
    for (const [type, expected] of [
      ["application/json; charset=utf-8", "application/json; charset=utf-8"],
      ["text/plain", "text/plain"],
      ["Application/Octet-Stream", "Application/Octet-Stream"],
      ["text/html; charset=utf-8", "application/octet-stream"],
      ["image/svg+xml", "application/octet-stream"],
      ["application/xhtml+xml", "application/octet-stream"],
      ["text/javascript", "application/octet-stream"],
      ["application/json-patch+json", "application/octet-stream"],
      [null, "application/octet-stream"],
    ] as const) {
      const upstream = createUpstream(() => {
        const answer = new Response("<script>alert(document.cookie)</script>");
        if (type === null) {
          answer.headers.delete("content-type");
        } else {
          answer.headers.set("content-type", type);
        }
        return answer;
      });
      const response = await forward(["v1", "web", "start"], { upstream });

      assert.equal(response.headers.get("content-type"), expected, String(type));
      assert.equal(response.headers.get("x-content-type-options"), "nosniff", String(type));
      assert.equal(
        response.headers.get("content-security-policy"),
        "default-src 'none'; sandbox",
        String(type),
      );
    }
  });

  test("rejects when the ingest point cannot be reached", async () => {
    const upstream = createUpstream(() => {
      throw new TypeError("fetch failed");
    });

    await assert.rejects(forward(["v1", "web", "start"], { upstream }), TypeError);
  });
});
