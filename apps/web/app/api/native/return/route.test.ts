import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { NextRequest } from "next/server";

import { env } from "@/env";

import { GET } from "./route";

// The way back from the app's browser sessions answers on the dashboard host only.

beforeEach(() => {
  Object.assign(env, {
    LOUEZ_MODE: "platform",
    NEXT_PUBLIC_APP_DOMAIN: "louez.test",
    NEXT_PUBLIC_DASHBOARD_SUBDOMAIN: "app",
    NEXT_PUBLIC_APP_URL: "https://app.louez.test",
  });
});

const ask = (host: string, to: string, extra?: Record<string, string>) =>
  GET(
    new NextRequest(`https://${host}/api/native/return?to=${encodeURIComponent(to)}`, {
      headers: { host, ...extra },
    }),
  );

test("on the dashboard host, the return opens the app on the dashboard path", () => {
  const response = ask("app.louez.test", "/dashboard/settings/payments");
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get("location"),
    "louez://native-return?to=%2Fdashboard%2Fsettings%2Fpayments",
  );
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("any other host answers 404", () => {
  for (const response of [
    ask("velo-brest.louez.test", "/dashboard"),
    ask("louez.test", "/dashboard"),
    ask("app.louez.test.evil.test", "/dashboard"),
    ask("app.louez.test", "/dashboard", { "x-forwarded-host": "velo-brest.louez.test" }),
  ]) {
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("location"), null);
  }
});
