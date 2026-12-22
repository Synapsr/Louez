import assert from "node:assert/strict";
import { test } from "node:test";

import { routeNativeLink } from "@/lib/native/link-routing";

import { legalLinks } from "./legal-links";

const APP = "https://app.louez.io";

test("on Louez Cloud, the menus link louez.io's policy in the person's language, then the terms", () => {
  assert.deepEqual(legalLinks({ standalone: false, billingEnabled: true, locale: "de" }), [
    { id: "privacy", href: "https://louez.io/de/legal/datenschutz" },
    { id: "terms", href: "/terms" },
  ]);
  assert.deepEqual(legalLinks({ standalone: false, billingEnabled: true, locale: "fr" })[0], {
    id: "privacy",
    href: "https://louez.io/fr/legal/politique-confidentialite",
  });
});

test("a standalone instance links its own privacy page, and terms only where it bills", () => {
  assert.deepEqual(legalLinks({ standalone: true, billingEnabled: false, locale: "fr" }), [
    { id: "privacy", href: "/privacy" },
  ]);
  assert.deepEqual(legalLinks({ standalone: true, billingEnabled: true, locale: "fr" }), [
    { id: "privacy", href: "/privacy" },
    { id: "terms", href: "/terms" },
  ]);
});

test("in the app, Louez Cloud's policy leaves the dashboard for the in-app browser", () => {
  const [privacy] = legalLinks({ standalone: false, billingEnabled: true, locale: "en" });
  assert.deepEqual(routeNativeLink({ href: privacy.href, origin: APP, download: null }), {
    kind: "external",
    url: "https://louez.io/en/legal/privacy-policy",
  });
});
