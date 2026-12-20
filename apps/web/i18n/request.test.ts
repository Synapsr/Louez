import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextRequest } from "next/server";

import de from "@/messages/de.json";

import { locales } from "./config";

process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
process.env.NEXT_PUBLIC_APP_DOMAIN = "example.com";
process.env.LOUEZ_MODE = "platform";

let request: NextRequest;
let proxy: typeof import("../proxy").proxy;
let configure: typeof import("./request").default;

mock.module("next/headers", {
  namedExports: { headers: async () => request.headers, cookies: async () => request.cookies },
});
mock.module("next-intl/server", {
  namedExports: { getRequestConfig: (factory: unknown) => factory },
});
mock.module("@/lib/storefront/get-store-by-slug", {
  namedExports: { getStoreBySlug: async () => ({ settings: { locale: "pl" } }) },
});

before(async () => {
  ({ proxy } = await import("../proxy"));
  ({ default: configure } = await import("./request"));
});

// Feed the request headers the proxy actually forwards into next-intl.
const visit = async (path: string, browser = "", cookie = "", host = "app.example.com") => {
  const url = `https://${host}${path}`;
  const headers = new Headers({ host });
  if (browser) headers.set("accept-language", browser);
  if (cookie) headers.set("cookie", `NEXT_LOCALE=${cookie}`);
  const response = await proxy(new NextRequest(url, { headers }));
  assert.equal(response.status, 200);
  assert.equal(response.cookies.has("NEXT_LOCALE"), false);
  const forwarded = new Headers();
  for (const name of response.headers.get("x-middleware-override-headers")?.split(",") ?? []) {
    const value = response.headers.get(`x-middleware-request-${name}`);
    if (value !== null) forwarded.set(name, value);
  }
  request = new NextRequest(url, { headers: forwarded });
  assert.equal(request.cookies.get("NEXT_LOCALE")?.value, cookie || undefined);
  return configure({ requestLocale: Promise.resolve(undefined) });
};

for (const path of ["/signup", "/login"]) {
  test(`${path} uses the site's supported language for this request only`, async () => {
    for (const locale of locales) {
      const result = await visit(`${path}?locale=${locale}`, "fr-FR", "it");
      assert.equal(result.locale, locale);
    }
    const german = await visit(`${path}?locale=de&ref_cta=home`, "fr-FR");
    assert.deepEqual(german.messages?.auth, de.auth);
    assert.equal((await visit("/dashboard?locale=de", "fr-FR", "it")).locale, "it");
  });

  test(`${path} without a valid site language ignores the old cookie`, async () => {
    for (const query of ["", "?locale=", "?locale=zz", "?locale=de-DE", "?locale=..%2Ffr"]) {
      assert.equal((await visit(path + query, "en-GB", "it")).locale, "en");
      assert.equal(
        (await visit(path + query, "ar,fr;q=0,ko-KR;q=0.4,ja;q=0.8", "it")).locale,
        "ja",
      );
      assert.equal((await visit(path + query, "ar,*;q=0.5", "it")).locale, "fr");
      assert.equal((await visit(path + query, "", "it")).locale, "fr");
    }
  });
}

test("a standalone instance also serves both auth pages in the requested language", async () => {
  process.env.LOUEZ_MODE = "standalone";
  try {
    assert.equal((await visit("/login?locale=de", "fr", "it")).locale, "de");
    assert.equal((await visit("/signup", "en", "it")).locale, "en");
  } finally {
    process.env.LOUEZ_MODE = "platform";
  }
});

test("the browser demo uses its validated language or the document's normal preference", async () => {
  assert.equal((await visit("/demo?trade=velo&locale=de", "fr", "it")).locale, "de");
  assert.equal((await visit("/demo?locale=zz", "en-GB")).locale, "en");
  assert.equal((await visit("/demo?locale=zz", "en-GB", "it")).locale, "it");
  assert.equal((await visit("/demo?locale=de&locale=fr", "en-GB", "it")).locale, "de");
});

test("legacy trade links start in the demo language before the streamed redirect", async () => {
  for (const trade of ["velo", "ski", "evenementiel"]) {
    const path = `/demo/${trade}?locale=de&utm_source=site`;
    assert.equal((await visit(path, "en", "it")).locale, "de");
    assert.equal((await visit(path, "en", "it", "shop.example.com")).locale, "it");
  }
  for (const path of ["/demo/signup", "/demo/exit", "/demo/rental-side", "/demo/unknown"]) {
    assert.equal((await visit(`${path}?locale=de`, "en", "it")).locale, "it");
  }
});

test("other pages and storefront rewrites retain their own language selection", async () => {
  for (const path of ["/login/reset", "/signup-extra", "/oauth", "/dashboard", "/onboarding"]) {
    assert.equal((await visit(`${path}?locale=de`, "fr", "it")).locale, "it");
  }
  for (const path of ["/signup", "/login", "/demo"]) {
    assert.equal((await visit(`${path}?locale=de`, "en", "it", "shop.example.com")).locale, "it");
    assert.equal((await visit(`${path}?locale=de`, "", "", "shop.example.com")).locale, "pl");
  }
});
