import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";

import { NextRequest } from "next/server";

import { LOUEZ_NATIVE_COOKIE } from "@/lib/native/protocol";

// The marker cookie of the Louez app (lib/native/marker-cookie.ts) is set on the
// app's own pages only: never on an answer a CDN may share with a browser.

process.env.SKIP_ENV_VALIDATION = "true";
process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
process.env.NEXT_PUBLIC_APP_DOMAIN = "example.com";
process.env.LOUEZ_MODE = "platform";

const APP = "Mozilla/5.0 (iPhone) LouezApp/1.0.0 (ios; protocol 1)";

let proxy: typeof import("./proxy").proxy;
before(async () => {
  ({ proxy } = await import("./proxy"));
});

afterEach(() => {
  process.env.LOUEZ_MODE = "platform";
});

const markerAt = async (path: string, host = "app.example.com") => {
  const response = await proxy(
    new NextRequest(`https://${host}${path}`, { headers: { host, "user-agent": APP } }),
  );
  return response.cookies.get(LOUEZ_NATIVE_COOKIE);
};

test("the app's pages of the dashboard host and the handoffs carry the marker", async () => {
  for (const path of [
    "/dashboard",
    "/dashboard?store=s1",
    "/login",
    "/onboarding",
    "/account/delete",
  ]) {
    const cookie = await markerAt(path);
    assert.equal(cookie?.value, "ios", path);
    assert.equal(cookie?.secure, true, path);
  }
  assert.equal((await markerAt("/handoffs/abc"))?.value, "ios");
});

test("files, assets, the analytics proxy and storefronts never do", async () => {
  for (const path of [
    "/ingest/e",
    "/files/store/logo.png",
    "/.well-known/apple-app-site-association",
    "/_next/static/chunks/app.js",
    "/manifest.webmanifest",
    "/velo-brest",
    "/partner/abc",
  ]) {
    assert.equal(await markerAt(path), undefined, path);
  }
  for (const path of ["/", "/terms", "/catalog"]) {
    assert.equal(await markerAt(path, "velo-brest.example.com"), undefined, `store host ${path}`);
  }
  assert.equal(await markerAt("/dashboard", "example.com"), undefined, "apex");
});

test("a standalone instance marks its dashboard, never its storefront", async () => {
  process.env.LOUEZ_MODE = "standalone";
  assert.equal((await markerAt("/dashboard", "rent.example.org"))?.value, "ios");
  assert.equal((await markerAt("/login", "rent.example.org"))?.value, "ios");
});

// Every page is rendered for a browser or for the app (the root layout reads
// which): no cache may hand one to the other.

const answerAt = (path: string, headers: Record<string, string>, host = "app.example.com") =>
  proxy(new NextRequest(`https://${host}${path}`, { headers: { host, ...headers } }));

const varyOf = (response: Response) =>
  (response.headers.get("vary") ?? "").split(",").map((name) => name.trim().toLowerCase());

test("the app's pages are never stored by a cache, and vary on what tells the app apart", async () => {
  const fromUserAgent = await answerAt("/dashboard", { "user-agent": APP });
  const fromCookie = await answerAt("/dashboard/reservations", {
    "user-agent": "Mozilla/5.0 (iPhone)",
    cookie: `${LOUEZ_NATIVE_COOKIE}=android`,
  });
  const onStore = await answerAt("/", { "user-agent": APP }, "velo-brest.example.com");
  for (const response of [fromUserAgent, fromCookie, onStore]) {
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(
      varyOf(response).filter((name) => name !== "rsc"),
      ["user-agent", "cookie"],
    );
  }
});

test("a browser's pages vary on the same headers, and keep the cache rules of their route", async () => {
  for (const [path, host] of [
    ["/dashboard", "app.example.com"],
    ["/catalog", "velo-brest.example.com"],
  ]) {
    const response = await answerAt(path, { "user-agent": "Mozilla/5.0 (Macintosh)" }, host);
    assert.equal(response.headers.get("cache-control"), null, path);
    assert.ok(varyOf(response).includes("user-agent"), path);
    assert.ok(varyOf(response).includes("cookie"), path);
  }
  const handoff = await answerAt("/handoffs/abc", { "user-agent": "Mozilla/5.0 (Macintosh)" });
  assert.equal(handoff.headers.get("cache-control"), "no-store");
});

test("APIs, files and the analytics proxy keep their own cache rules", async () => {
  for (const path of [
    "/api/stores/velo/availability",
    "/ingest/e",
    "/_next/static/chunks/app.js",
  ]) {
    const response = await answerAt(path, { "user-agent": APP });
    assert.equal(response.headers.get("cache-control"), null, path);
    assert.equal(response.headers.get("vary"), null, path);
  }
});
