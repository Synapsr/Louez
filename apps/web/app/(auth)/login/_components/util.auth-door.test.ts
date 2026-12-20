import assert from "node:assert/strict";
import { test } from "node:test";

import { authDoorHref } from "./util.auth-door";

test("the switch keeps the language, callback, agent request and campaign", () => {
  const href = authDoorHref(
    "/signup",
    new URLSearchParams({
      callbackUrl: "/invitation/abc",
      client_id: "https://claude.ai/oauth/client.json",
      sig: "signature",
      prompt: "consent",
      from: "reeent",
      locale: "de",
      utm_source: "newsletter",
    }),
  );
  const url = new URL(href, "https://app.example.com");
  assert.equal(url.pathname, "/signup");
  assert.equal(url.searchParams.get("callbackUrl"), "/invitation/abc");
  assert.equal(url.searchParams.get("client_id"), "https://claude.ai/oauth/client.json");
  assert.equal(url.searchParams.get("sig"), "signature");
  assert.equal(url.searchParams.get("from"), "reeent");
  assert.equal(url.searchParams.get("locale"), "de");
  assert.equal(url.searchParams.get("utm_source"), "newsletter");
});

test("an error stays on the page it was sent to", () => {
  assert.equal(
    authDoorHref("/login", new URLSearchParams({ error: "access_denied", ref: "LOUEZABC" })),
    "/login?ref=LOUEZABC",
  );
});

test("no query gives the bare path", () => {
  assert.equal(authDoorHref("/login", new URLSearchParams()), "/login");
  assert.equal(authDoorHref("/signup", new URLSearchParams({ error: "x" })), "/signup");
});

test("a value shaped like a URL stays a query value", () => {
  const href = authDoorHref("/login", new URLSearchParams({ callbackUrl: "//evil.example" }));
  const url = new URL(href, "https://app.example.com");
  assert.equal(url.origin, "https://app.example.com");
  assert.equal(url.pathname, "/login");
  assert.equal(url.searchParams.get("callbackUrl"), "//evil.example");
});
