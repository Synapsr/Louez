import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { env } from "@/env";

import { GET as apple } from "@/app/.well-known/apple-app-site-association/route";
import { GET as android } from "@/app/.well-known/assetlinks.json/route";

const appId = "3RZSUHDN87.io.louez.app";
const fingerprint = "AF:".repeat(31) + "0B";
const dashboard = "console.example.test";
const request = (host: string, extra?: Record<string, string>) =>
  new Request(`https://${host}/.well-known/`, { headers: { host, ...extra } });

beforeEach(() => {
  Object.assign(env, {
    LOUEZ_MODE: "platform",
    NEXT_PUBLIC_APP_DOMAIN: "example.test",
    NEXT_PUBLIC_DASHBOARD_SUBDOMAIN: "console",
    NEXT_PUBLIC_APP_URL: `https://${dashboard}`,
    NATIVE_APP_IOS_APP_IDS: appId,
    NATIVE_APP_ANDROID_PACKAGE: "io.louez.app",
    NATIVE_APP_ANDROID_SHA256: fingerprint,
  });
});

test("Apple associates the listed apps with credentials and only the app's links", async () => {
  const beta = `${appId}.beta`;
  Reflect.set(env, "NATIVE_APP_IOS_APP_IDS", `${appId}, ${beta}, ${appId}`);
  const result = apple(request("CONSOLE.example.test:443"));
  assert.equal(result.status, 200);
  assert.match(result.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await result.json(), {
    webcredentials: { apps: [appId, beta] },
    applinks: {
      details: [
        {
          appIDs: [appId, beta],
          components: [
            { "/": "/dashboard" },
            { "/": "/dashboard/*" },
            { "/": "/account/delete/confirm" },
            { "/": "/account/delete/confirm/*" },
          ],
        },
      ],
    },
  });
});

test("Android publishes the package and deduplicated signing certificate fingerprints", async () => {
  const next = "01:".repeat(31) + "AB";
  Reflect.set(
    env,
    "NATIVE_APP_ANDROID_SHA256",
    `${fingerprint.toLowerCase()}, ${fingerprint}, ${next}`,
  );
  const result = android(request(dashboard));
  assert.equal(result.status, 200);
  assert.match(result.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await result.json(), [
    {
      relation: [
        "delegate_permission/common.handle_all_urls",
        "delegate_permission/common.get_login_creds",
      ],
      target: {
        namespace: "android_app",
        package_name: "io.louez.app",
        sha256_cert_fingerprints: [fingerprint, next],
      },
    },
  ]);
});

test("both endpoints reject storefront, apex, lookalike and conflicting hosts", () => {
  for (const get of [apple, android]) {
    for (const host of [
      "shop.example.test",
      "example.test",
      "www.example.test",
      "console.other.test",
      "localhost:3000",
    ]) {
      assert.equal(get(request(host)).status, 404, host);
    }
    assert.equal(get(request("shop.example.test", { "x-forwarded-host": dashboard })).status, 404);
    assert.equal(get(request(dashboard, { "x-forwarded-host": "shop.example.test" })).status, 404);
    assert.equal(get(new Request(`https://${dashboard}`)).status, 404);
  }
});

test("missing and malformed configuration disables only the affected platform", () => {
  const req = request(dashboard);
  for (const missing of [undefined, "", " ", "invalid"]) {
    Reflect.set(env, "NATIVE_APP_IOS_APP_IDS", missing);
    assert.equal(apple(req).status, 404);
    assert.equal(android(req).status, 200);
    Reflect.set(env, "NATIVE_APP_IOS_APP_IDS", appId);
    Reflect.set(env, "NATIVE_APP_ANDROID_SHA256", missing);
    assert.equal(android(req).status, 404);
    assert.equal(apple(req).status, 200);
    Reflect.set(env, "NATIVE_APP_ANDROID_SHA256", fingerprint);
    Reflect.set(env, "NATIVE_APP_ANDROID_PACKAGE", missing);
    assert.equal(android(req).status, 404);
    Reflect.set(env, "NATIVE_APP_ANDROID_PACKAGE", "io.louez.app");
  }
});

test("a configured standalone instance serves only its own host", () => {
  Object.assign(env, {
    LOUEZ_MODE: "standalone",
    NEXT_PUBLIC_APP_URL: "https://rental.example.org",
  });
  assert.equal(apple(request("rental.example.org")).status, 200);
  assert.equal(android(request(dashboard)).status, 404);
});
