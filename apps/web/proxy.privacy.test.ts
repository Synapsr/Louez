import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";

import { NextRequest } from "next/server";

import { LOUEZ_NATIVE_COOKIE } from "@/lib/native/protocol";

// Louez Cloud has one privacy policy, louez.io's: the dashboard's /privacy sends there,
// in the visitor's language. A standalone instance keeps its own page, and a store's
// pages are never redirected.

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

const visit = (path: string, headers: Record<string, string> = {}, host = "app.example.com") =>
  proxy(new NextRequest(`https://${host}${path}`, { headers: { host, ...headers } }));

test("the dashboard's privacy page sends to louez.io's, temporarily and uncached", async () => {
  for (const path of ["/privacy", "/privacy/", "/privacy?from=app"]) {
    const response = await visit(path, { "accept-language": "fr-FR,fr;q=0.9" });
    assert.equal(response.status, 307, path);
    assert.equal(
      response.headers.get("location"),
      "https://louez.io/fr/legal/politique-confidentialite",
      path,
    );
    assert.equal(response.headers.get("cache-control"), "private, no-store", path);
    assert.match(response.headers.get("vary") ?? "", /Accept-Language/, path);
  }
});

test("the policy opens in the dashboard's language, then the browser's, then English", async () => {
  const location = async (headers: Record<string, string>) =>
    (await visit("/privacy", headers)).headers.get("location");

  assert.equal(
    await location({ cookie: "NEXT_LOCALE=de", "accept-language": "fr" }),
    "https://louez.io/de/legal/datenschutz",
  );
  assert.equal(
    await location({ "accept-language": "pt-BR,pt;q=0.9,en;q=0.8" }),
    "https://louez.io/pt/legal/politica-privacidade",
  );
  assert.equal(
    await location({ "accept-language": "ja" }),
    "https://louez.io/ja/legal/privacy-policy",
  );
  // A language the site does not have, a bad cookie, or none at all: the site's English.
  assert.equal(
    await location({ "accept-language": "sv-SE" }),
    "https://louez.io/en/legal/privacy-policy",
  );
  assert.equal(
    await location({ cookie: "NEXT_LOCALE=xx" }),
    "https://louez.io/en/legal/privacy-policy",
  );
  assert.equal(await location({}), "https://louez.io/en/legal/privacy-policy");
});

test("the apex and www hosts send there too", async () => {
  for (const host of ["example.com", "www.example.com"]) {
    const response = await visit("/privacy", {}, host);
    assert.equal(response.status, 307, host);
    assert.equal(response.headers.get("location"), "https://louez.io/en/legal/privacy-policy");
  }
});

test("in the Louez app, the redirect is neither marked nor stored", async () => {
  const response = await visit("/privacy", { "user-agent": APP });
  assert.equal(response.status, 307);
  assert.equal(response.cookies.get(LOUEZ_NATIVE_COOKIE), undefined);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("a store's pages and the other legal pages are never redirected", async () => {
  const storefront = await visit("/privacy", {}, "velo-brest.example.com");
  assert.equal(storefront.headers.get("location"), null);
  assert.match(storefront.headers.get("x-middleware-rewrite") ?? "", /\/velo-brest\/privacy$/);
  for (const path of ["/legal", "/terms"]) {
    const page = await visit(path, {}, "velo-brest.example.com");
    assert.equal(page.headers.get("location"), null, path);
  }
  for (const path of ["/privacy-settings", "/dashboard/privacy", "/account/delete"]) {
    assert.equal((await visit(path)).headers.get("location"), null, path);
  }
});

test("a standalone instance keeps its own privacy page", async () => {
  process.env.LOUEZ_MODE = "standalone";
  const realFetch = globalThis.fetch;
  try {
    // A fresh install shows the dashboard's own page.
    globalThis.fetch = async () => new Response(null, { status: 404 });
    const fresh = await visit("/privacy", { "accept-language": "fr" }, "rent.example.org");
    assert.equal(fresh.status, 200);
    assert.equal(fresh.headers.get("location"), null);
    // With its store, the path stays the instance's, as before.
    globalThis.fetch = async () => Response.json({ slug: "solo" });
    const withStore = await visit("/privacy", {}, "rent.example.org");
    assert.equal(withStore.headers.get("location"), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});
