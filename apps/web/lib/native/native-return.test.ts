import assert from "node:assert/strict";
import { test } from "node:test";

import { nativeReturnAppUrl, nativeReturnUrl, sanitizeNativeReturnPath } from "./native-return";

test("a dashboard or onboarding path of this site is kept, with its query", () => {
  assert.equal(
    sanitizeNativeReturnPath("/dashboard/settings/payments/callback?next=%2Fonboarding%2Fsource"),
    "/dashboard/settings/payments/callback?next=%2Fonboarding%2Fsource",
  );
  assert.equal(sanitizeNativeReturnPath("/onboarding/source"), "/onboarding/source");
  assert.equal(sanitizeNativeReturnPath("/dashboard"), "/dashboard");
});

test("anything else becomes the dashboard", () => {
  for (const to of [
    null,
    "",
    "https://evil.test/dashboard",
    "//evil.test/dashboard",
    "/\\evil.test",
    "/dashboards",
    "/api/export",
    "javascript:alert(1)",
    "/dashboard/../admin",
    "/dashboard/%2e%2e/admin",
    "/dashboard/..%2Fadmin",
    "/dashboard/..%2fapi%2fexport",
    "/dashboard/%5C..%5Cadmin",
    "/onboarding/%2E%2E",
    "/dashboard/x%2Fy?next=%2Fonboarding",
  ]) {
    assert.equal(sanitizeNativeReturnPath(to), "/dashboard", String(to));
  }
});

test("the way back goes through the return route, then to the app's scheme", () => {
  assert.equal(
    nativeReturnUrl(
      "https://app.louez.test",
      "/dashboard/settings/payments/callback?next=%2Fonboarding%2Fsource",
    ),
    "https://app.louez.test/api/native/return?to=%2Fdashboard%2Fsettings%2Fpayments%2Fcallback%3Fnext%3D%252Fonboarding%252Fsource",
  );
  assert.equal(
    nativeReturnAppUrl("/dashboard/settings/payments/callback"),
    "louez://native-return?to=%2Fdashboard%2Fsettings%2Fpayments%2Fcallback",
  );
});
