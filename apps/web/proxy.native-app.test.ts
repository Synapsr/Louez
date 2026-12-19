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
  for (const path of ["/dashboard", "/dashboard?store=s1", "/login", "/onboarding", "/privacy"]) {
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
