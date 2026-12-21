import assert from "node:assert/strict";
import { test } from "node:test";

import {
  defaultFileMode,
  filenameFromResponse,
  isSameOriginDownloadUrl,
  startAuthSession,
} from "./capabilities";

const origin = "https://app.louez.test";

test("the app may only have the page fetch this origin's file routes", () => {
  assert.equal(isSameOriginDownloadUrl("/api/export/customers", origin), true);
  assert.equal(isSameOriginDownloadUrl(`${origin}/api/calendar/ics`, origin), true);
  assert.equal(isSameOriginDownloadUrl("/dashboard/settings", origin), false);
  assert.equal(isSameOriginDownloadUrl("https://evil.test/api/export/customers", origin), false);
});

test("a download keeps the name its answer gives", () => {
  const named = (disposition: string) =>
    filenameFromResponse(
      new Response(null, { headers: { "content-disposition": disposition } }),
      "file",
    );
  assert.equal(named(`attachment; filename="contrat-42.pdf"`), "contrat-42.pdf");
  assert.equal(named("attachment; filename*=UTF-8''r%C3%A9servations.csv"), "réservations.csv");
  assert.equal(filenameFromResponse(new Response(null), "fallback.pdf"), "fallback.pdf");
});

test("a PDF opens in the preview, anything else in the share sheet", () => {
  assert.equal(defaultFileMode("application/pdf"), "preview");
  assert.equal(defaultFileMode("text/csv; charset=utf-8"), "share");
});

test("in the app, a flow that leaves the dashboard never runs in the WebView", async () => {
  const location = { href: "https://app.louez.test/dashboard/settings/payments" };
  const stripe = "https://connect.stripe.com/setup/e/acct_1/abc";
  const run = async (userAgent: string) => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: { userAgent }, configurable: true });
    Object.defineProperty(globalThis, "window", { value: { location }, configurable: true });
    try {
      return await startAuthSession(stripe);
    } finally {
      if (saved) Object.defineProperty(globalThis, "navigator", saved);
      Reflect.deleteProperty(globalThis, "window");
    }
  };
  // The app's bridge is missing (not installed on this page): no browser session to run.
  assert.equal(await run("Mozilla/5.0 LouezApp/1.0.0 (ios; protocol 1)"), "failed");
  assert.equal(location.href, "https://app.louez.test/dashboard/settings/payments");
  // A browser simply goes there.
  assert.equal(await run("Mozilla/5.0 (Macintosh) Safari/605"), "left");
  assert.equal(location.href, stripe);
});
