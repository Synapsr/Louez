import assert from "node:assert/strict";
import { test } from "node:test";

import { NextRequest, NextResponse } from "next/server";

import { markNativeAppSession } from "./marker-cookie";
import { LOUEZ_NATIVE_COOKIE } from "./protocol";

const request = (userAgent: string, url = "https://app.louez.test/dashboard") =>
  new NextRequest(url, { headers: { "user-agent": userAgent } });

test("a request from the app leaves an HttpOnly marker cookie holding the platform", () => {
  const response = NextResponse.next();
  markNativeAppSession(request("Mozilla/5.0 LouezApp/1.0.0 (ios; protocol 1)"), response);
  const cookie = response.cookies.get(LOUEZ_NATIVE_COOKIE);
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
