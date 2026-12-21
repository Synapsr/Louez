import assert from "node:assert/strict";
import { test } from "node:test";

import { NextRequest, NextResponse } from "next/server";

import { markNativeAppSession } from "./marker-cookie";
import { LOUEZ_NATIVE_COOKIE } from "./protocol";

const APP = "Mozilla/5.0 LouezApp/1.0.0 (ios; protocol 1)";

const request = (userAgent: string, url = "https://app.louez.test/dashboard") =>
  new NextRequest(url, { headers: { "user-agent": userAgent } });

const markerOf = (url: string, response = NextResponse.next()) => {
  markNativeAppSession(request(APP, url), response);
  return response.cookies.get(LOUEZ_NATIVE_COOKIE);
};

test("a request from the app leaves an HttpOnly marker cookie holding the platform", () => {
  const cookie = markerOf("https://app.louez.test/dashboard");
  assert.equal(cookie?.value, "ios");
  assert.equal(cookie?.httpOnly, true);
  assert.equal(cookie?.secure, true);
  assert.equal(cookie?.path, "/");
});

test("a browser gets no cookie", () => {
  const response = NextResponse.next();
  markNativeAppSession(request("Mozilla/5.0 (iPhone) Safari/604.1"), response);
  assert.equal(response.cookies.get(LOUEZ_NATIVE_COOKIE), undefined);
});

test("the cookie is secure everywhere but on a loopback host, whatever the scheme", () => {
  // TLS ends upstream: the app server sees http.
  assert.equal(markerOf("http://app.louez.test/dashboard")?.secure, true);
  assert.equal(markerOf("http://localhost:3000/dashboard")?.secure, false);
});

test("no cookie on APIs, files, static assets or pages outside the app", () => {
  for (const path of [
    "/api/native/return",
    "/ingest/e",
    "/_next/static/chunks/app.js",
    "/files/store/logo.png",
    "/.well-known/apple-app-site-association",
    "/favicon.ico",
    "/dashboard/logo.png",
    "/velo-brest/catalog",
  ]) {
    assert.equal(markerOf(`https://app.louez.test${path}`), undefined, path);
  }
});

test("no cookie on an answer a shared cache may keep", () => {
  for (const value of ["public, max-age=3600", "max-age=60,PUBLIC"]) {
    const response = NextResponse.next({ headers: { "cache-control": value } });
    assert.equal(markerOf("https://app.louez.test/dashboard", response), undefined, value);
  }
  const response = NextResponse.next({ headers: { "cache-control": "no-store" } });
  assert.equal(markerOf("https://app.louez.test/handoffs/abc", response)?.value, "ios");
});
