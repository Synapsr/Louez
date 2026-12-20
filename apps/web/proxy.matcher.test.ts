import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { before, test } from "node:test";
import type { NextRequest as NextRequestType } from "next/server";

// Next's server runtime puts AsyncLocalStorage on globalThis before any of its
// modules load; without it, its stores fall back to a fake that throws once a
// response touches them, after the test. So Next is loaded after this line.
(globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??=
  AsyncLocalStorage;

process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
process.env.NEXT_PUBLIC_APP_DOMAIN = "example.com";
process.env.LOUEZ_MODE = "platform";

let proxy: typeof import("./proxy").proxy;
let config: typeof import("./proxy").config;
let NextRequest: typeof NextRequestType;
let unstable_doesMiddlewareMatch: typeof import("next/experimental/testing/server").unstable_doesMiddlewareMatch;
before(async () => {
  ({ unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server"));
  ({ NextRequest } = await import("next/server"));
  ({ proxy, config } = await import("./proxy"));
});

const visit = (path: string) =>
  proxy(
    new NextRequest(`https://app.example.com${path}`, {
      headers: { host: "app.example.com", "x-store-slug": "forged" },
    }),
  );

test("Next's compiled matcher excludes only the API and internal asset segments", () => {
  // The OpenReplay proxy too: a storefront host reaches it as is, never rewritten to its slug.
  for (const url of [
    "/api",
    "/api/health",
    "/api/openreplay/v1/web/i",
    "/_next/static/a.js",
    "/_next/image",
    "/favicon.ico",
  ]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), false, url);
  }
});

test("Next's compiled matcher routes prefix-sharing paths through header sanitization", async () => {
  for (const path of [
    "/api-bikes/about",
    "/api-bikes/embed",
    "/ingest-shop/about",
    "/favicon.ico-shop/about",
    "/_next/static-shop/about",
    "/_next/image-shop/about",
    "/faviconXico",
  ]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url: path }), true, path);
    const response = await visit(path);
    assert.ok(response.headers.get("x-middleware-override-headers")?.split(",").includes("host"));
    assert.equal(response.headers.get("x-middleware-request-x-store-slug"), null, path);
  }
});

test("API and ingest pass-through uses complete segments, not storefront slug prefixes", async () => {
  for (const path of ["/api", "/api/health", "/ingest", "/ingest/batch"]) {
    const response = await visit(path);
    assert.equal(response.headers.get("x-middleware-rewrite"), null, path);
    assert.equal(response.headers.get("content-security-policy"), null, path);
  }
  for (const path of ["/api-bikes/about", "/api-bikes/embed", "/ingest-shop/about"]) {
    assert.ok((await visit(path)).headers.get("content-security-policy"), path);
  }
});
