import assert from "node:assert/strict";
import { test } from "node:test";

import { applyNativeAppCachePolicy } from "@/lib/native/cache-policy";
import { LOUEZ_NATIVE_COOKIE } from "@/lib/native/protocol";

const APP = "Mozilla/5.0 (iPhone) LouezApp/1.0.0 (ios; protocol 1)";

const apply = (requestHeaders: Record<string, string>, responseHeaders: Record<string, string>) => {
  const response = { headers: new Headers(responseHeaders) };
  applyNativeAppCachePolicy({ headers: new Headers(requestHeaders) }, response);
  return response.headers;
};

test("an app answer is never stored, whatever its route asked for", () => {
  const headers = apply({ "user-agent": APP }, { "cache-control": "public, max-age=600" });
  assert.equal(headers.get("cache-control"), "private, no-store");
  assert.equal(headers.get("vary"), "User-Agent, Cookie");
});

test("the marker cookie alone makes an app answer", () => {
  const headers = apply({ cookie: `${LOUEZ_NATIVE_COOKIE}=ios` }, {});
  assert.equal(headers.get("cache-control"), "private, no-store");
});

test("a browser answer keeps its cache rules and only gains the Vary names", () => {
  const headers = apply(
    { "user-agent": "Mozilla/5.0 (Macintosh)" },
    { "cache-control": "public, max-age=60", vary: "Accept-Encoding, cookie" },
  );
  assert.equal(headers.get("cache-control"), "public, max-age=60");
  assert.equal(headers.get("vary"), "Accept-Encoding, cookie, User-Agent");
});

test("Vary: * already varies on everything", () => {
  assert.equal(apply({}, { vary: "*" }).get("vary"), "*");
});
