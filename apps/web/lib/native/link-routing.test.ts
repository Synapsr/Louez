import assert from "node:assert/strict";
import { test } from "node:test";

import { routeNativeLink } from "./link-routing";

const origin = "https://app.louez.test";
const route = (href: string, download: string | null = null) =>
  routeNativeLink({ href, origin, download });

test("dashboard pages stay in the WebView", () => {
  assert.deepEqual(route("/dashboard/reservations"), { kind: "page" });
  assert.deepEqual(route(`${origin}/dashboard/customers?q=a`), { kind: "page" });
});

test("sign-in, setup, handoff and legal pages, APIs and images stay in the WebView", () => {
  for (const href of [
    "/login?callbackUrl=%2Fdashboard",
    "/onboarding/store",
    "/invitation/abc",
    "/handoffs/abc",
    "/terms",
    "/privacy",
    "/account/delete/confirm",
    "/api/auth/callback/google",
    "/files/store/logo.png",
  ]) {
    assert.deepEqual(route(href), { kind: "page" }, href);
  }
});

test("storefronts and other pages of the dashboard host open in the in-app browser", () => {
  for (const path of [
    "/velo-brest",
    "/velo-brest/catalog?category=vtt",
    "/partner/abc",
    "/admin",
  ]) {
    assert.deepEqual(route(path), { kind: "external", url: `${origin}${path}` }, path);
  }
});

test("files of the dashboard go to the app, by route or by download attribute", () => {
  assert.deepEqual(route("/api/export/reservations?format=csv"), {
    kind: "download",
    url: `${origin}/api/export/reservations?format=csv`,
    filename: null,
  });
  assert.deepEqual(route("/api/purchase-invoices/V1StGXR8_Z5jdHi6B-myT"), {
    kind: "download",
    url: `${origin}/api/purchase-invoices/V1StGXR8_Z5jdHi6B-myT`,
    filename: null,
  });
  assert.deepEqual(route("/files/report", "report.pdf"), {
    kind: "download",
    url: `${origin}/files/report`,
    filename: "report.pdf",
  });
  assert.equal(route("blob:https://app.louez.test/0b2c", "statement.csv").kind, "download");
  assert.deepEqual(route("blob:https://app.louez.test/0b2c"), { kind: "page" });
});

test("other sites open in the in-app browser", () => {
  assert.deepEqual(route("https://help.louez.test/article"), {
    kind: "external",
    url: "https://help.louez.test/article",
  });
});

test("system links, WhatsApp and purchase pages are left to the app", () => {
  for (const href of [
    "mailto:hello@example.com",
    "tel:+33600000000",
    "sms:+33600000000",
    "https://wa.me/33600000000",
    "https://checkout.stripe.com/c/pay/abc",
    "https://billing.stripe.com/p/session/abc",
  ]) {
    assert.deepEqual(route(href), { kind: "page" }, href);
  }
});
