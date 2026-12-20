import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { forwardOpenReplayRequest } from "./handler";

// The tracker's requests reach the configured ingest point through the app:
// same endpoint, body and status, none of the app's cookies or credentials,
// and never another server or another path than the ingest point's.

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

const forward = (
  path: string[],
  {
    ingestPoint = INGEST_POINT,
    request = new Request(`https://app.example.com/api/openreplay/${path.join("/")}`),
    upstream = createUpstream(),
  }: {
    ingestPoint?: string;
    request?: Request;
    upstream?: ReturnType<typeof createUpstream>;
  } = {},
) =>
  forwardOpenReplayRequest({
    request,
    path,
    ingestPoint,
    fetchUpstream: upstream.fetchUpstream,
  });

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
        request: new Request("https://app.example.com/api/openreplay/v1/web/start"),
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
    assert.ok(call?.init?.body instanceof ArrayBuffer);
    assert.deepEqual(new Uint8Array(call.init.body), batch);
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

  test("streams the answer back with its type only: no cookie, encoding or caching", async () => {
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
      "content-type": "application/json",
    });
    assert.equal(await response.text(), '{"token":"t"}');
  });

  test("rejects when the ingest point cannot be reached", async () => {
    const upstream = createUpstream(() => {
      throw new TypeError("fetch failed");
    });

    await assert.rejects(forward(["v1", "web", "start"], { upstream }), TypeError);
  });
});
