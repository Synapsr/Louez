import assert from "node:assert/strict";
import { test } from "node:test";

import { createLoginUrl, internalPath, sanitizeCallbackUrl } from "./util.url";

const APP_URL = "https://louez.example.com";

test("accepts relative callback paths", () => {
  assert.equal(sanitizeCallbackUrl("/dashboard/reservations"), "/dashboard/reservations");
});

test("accepts absolute callbacks on the app domain and its subdomains", () => {
  assert.equal(
    sanitizeCallbackUrl("https://louez.example.com/dashboard", APP_URL),
    "https://louez.example.com/dashboard",
  );
  assert.equal(
    sanitizeCallbackUrl("https://camera.louez.example.com/rental", APP_URL),
    "https://camera.louez.example.com/rental",
  );
});

test("rejects absolute callbacks from another domain", () => {
  assert.equal(sanitizeCallbackUrl("https://example.net/phishing", APP_URL), "/dashboard");
});

test("builds a login URL with a validated callback", () => {
  assert.equal(
    createLoginUrl("https://camera.louez.example.com/rental", APP_URL),
    "/login?callbackUrl=https%3A%2F%2Fcamera.louez.example.com%2Frental",
  );
});

// An OAuth authorization request: dots and `+` in its query, its redirect URI encoded.
const AUTHORIZE =
  "/api/auth/oauth2/authorize?client_id=client.example&redirect_uri=https%3A%2F%2Fclient.example%2Fcallback&scope=openid+profile&state=a.b-c&code_challenge=x_y";

/** Spellings of another site a path check must never let through. */
const ELSEWHERE = [
  "/a/..//evil.example",
  "/a/%2e%2e//evil.example",
  "/.//evil.example",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "https://evil.example",
  "javascript:alert(1)",
];

test("keeps a path of this app, an OAuth authorization request included", () => {
  assert.equal(internalPath("/dashboard"), "/dashboard");
  assert.equal(
    internalPath("/dashboard/reservations?status=pending#top"),
    "/dashboard/reservations?status=pending#top",
  );
  assert.equal(internalPath(AUTHORIZE), AUTHORIZE);
  assert.equal(sanitizeCallbackUrl(AUTHORIZE, APP_URL), AUTHORIZE);
});

test("never lets a callback leave the app, whatever its spelling", () => {
  for (const value of ELSEWHERE) {
    assert.equal(internalPath(value), null, value);
    assert.equal(sanitizeCallbackUrl(value, APP_URL), "/dashboard", value);
  }
  assert.equal(internalPath("dashboard"), null);
  assert.equal(internalPath(""), null);
  assert.equal(internalPath(null), null);
});
