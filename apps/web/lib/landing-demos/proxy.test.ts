import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy";

// The proxy reads the public app URL and domain on its first request.
process.env.NEXT_PUBLIC_APP_URL = "https://app.louez.io";
process.env.NEXT_PUBLIC_APP_DOMAIN = "louez.io";

test("demo requests bypass both dashboard and storefront resolution", async () => {
  for (const host of ["app.louez.io", "shop.louez.io", "localhost:3000"]) {
    const response = await proxy(
      new NextRequest(`https://${host}/demos/landing/rental`, { headers: { host } }),
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-middleware-request-x-louez-public-demo"), "1");
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(response.headers.get("x-middleware-rewrite"), null);
    assert.equal(response.headers.get("set-cookie"), null);
  }
});

test("demo routes reject writes and externally supplied layout markers", async () => {
  const response = await proxy(
    new NextRequest("https://app.louez.io/demos/landing/rental", { method: "POST" }),
  );
  assert.equal(response.status, 405);
  const spoof = await proxy(
    new NextRequest("https://app.louez.io/dashboard", { headers: { "x-louez-public-demo": "1" } }),
  );
  assert.equal(spoof.status, 400);
});

test("demo document language follows the validated query", async () => {
  for (const locale of ["zh", "ja", "ru", "id", "ko", "unknown"]) {
    const response = await proxy(
      new NextRequest(`https://app.louez.io/demos/landing/storefront?locale=${locale}`),
    );
    assert.equal(
      response.headers.get("x-middleware-request-x-louez-demo-locale"),
      locale === "unknown" ? "fr" : locale,
    );
  }
  const spoof = await proxy(
    new NextRequest("https://app.louez.io/dashboard", { headers: { "x-louez-demo-locale": "ja" } }),
  );
  assert.equal(spoof.status, 400);
});

test("the trade picker and browser demo skip real store tracking without affecting signup", async () => {
  for (const path of ["/demo?locale=fr", "/demo?locale=de&trade=velo", "/signup"]) {
    const response = await proxy(
      new NextRequest("https://app.louez.io" + path, { headers: { host: "app.louez.io" } }),
    );
    const demo = path.startsWith("/demo");
    assert.equal(
      response.headers.get("x-middleware-request-x-louez-public-demo"),
      demo ? "browser" : null,
    );
    assert.equal(
      response.headers.get("x-middleware-request-x-louez-demo-locale"),
      new URL(path, "https://app.louez.io").searchParams.get("locale"),
    );
    assert.equal(response.headers.get("x-middleware-request-x-store-slug"), null);
  }
});
