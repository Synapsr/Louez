import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BROWSER_CONTEXT,
  nativeAppContextFromHeaders,
  resolveNativeAppContext,
} from "./app-context";

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Mobile LouezApp/1.2.0 (android; protocol 1)";

test("the app's user agent names its platform, version and protocol", () => {
  assert.deepEqual(resolveNativeAppContext({ userAgent: ANDROID_UA, markerCookie: null }), {
    isNativeApp: true,
    platform: "android",
    appVersion: "1.2.0",
    protocolVersion: 1,
  });
});

test("without the user agent, the marker cookie still says app, with its platform only", () => {
  assert.deepEqual(
    resolveNativeAppContext({ userAgent: "Mozilla/5.0 Safari", markerCookie: "ios" }),
    {
      isNativeApp: true,
      platform: "ios",
      appVersion: null,
      protocolVersion: null,
    },
  );
});

test("a browser, or a cookie with another value, is the web", () => {
  assert.equal(
    resolveNativeAppContext({ userAgent: "Mozilla/5.0 Safari", markerCookie: null }),
    BROWSER_CONTEXT,
  );
  assert.equal(
    resolveNativeAppContext({ userAgent: null, markerCookie: "windows" }),
    BROWSER_CONTEXT,
  );
});

test("raw request headers give the same answer", () => {
  assert.equal(
    nativeAppContextFromHeaders(new Headers({ "user-agent": ANDROID_UA })).platform,
    "android",
  );
  assert.equal(
    nativeAppContextFromHeaders(new Headers({ cookie: "theme=dark; louez_native_app=ios" }))
      .platform,
    "ios",
  );
  assert.equal(nativeAppContextFromHeaders(new Headers()).isNativeApp, false);
});
