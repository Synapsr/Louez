import assert from "node:assert/strict";
import { test } from "node:test";

import { isNativeAppPagePath, isNativeResourcePath } from "./app-pages";

test("the dashboard, sign-in, setup, handoff and legal pages are the app's", () => {
  for (const path of [
    "/",
    "/dashboard",
    "/dashboard/reservations/r1",
    "/login",
    "/signup",
    "/register",
    "/change-password",
    "/onboarding/store",
    "/invitation/abc",
    "/online-store",
    "/oauth/consent",
    "/handoffs/abc",
    "/terms",
    "/privacy",
    "/account/delete/confirm",
    "/account-deleted",
  ]) {
    assert.equal(isNativeAppPagePath(path), true, path);
  }
});

test("storefronts and the other pages of the dashboard host are not", () => {
  for (const path of [
    "/velo-brest",
    "/velo-brest/catalog",
    "/velo-brest/account",
    "/account",
    "/dashboards",
    "/partner/abc",
    "/admin",
    "/demo",
    "/api/export",
  ]) {
    assert.equal(isNativeAppPagePath(path), false, path);
  }
});

test("APIs and stored images are resources, never pages", () => {
  assert.equal(isNativeResourcePath("/api/native/return"), true);
  assert.equal(isNativeResourcePath("/files/store/logo.png"), true);
  assert.equal(isNativeResourcePath("/apis"), false);
  assert.equal(isNativeResourcePath("/dashboard"), false);
});
