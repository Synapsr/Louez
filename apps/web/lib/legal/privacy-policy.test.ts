import assert from "node:assert/strict";
import { test } from "node:test";

import { supportedLocales } from "@louez/types";

import { routeNativeLink } from "@/lib/native/link-routing";

import { isDashboardPrivacyPath, louezPrivacyPolicyUrl, privacyPolicyHref } from "./privacy-policy";

test("every language of the app has its louez.io policy, as the site routes it", () => {
  const expected = {
    fr: "https://louez.io/fr/legal/politique-confidentialite",
    en: "https://louez.io/en/legal/privacy-policy",
    it: "https://louez.io/it/legal/politica-privacy",
    nl: "https://louez.io/nl/legal/privacybeleid",
    pt: "https://louez.io/pt/legal/politica-privacidade",
    de: "https://louez.io/de/legal/datenschutz",
    es: "https://louez.io/es/legal/politica-privacidad",
    pl: "https://louez.io/pl/legal/polityka-prywatnosci",
    zh: "https://louez.io/zh/legal/privacy-policy",
    ja: "https://louez.io/ja/legal/privacy-policy",
    ru: "https://louez.io/ru/legal/privacy-policy",
    id: "https://louez.io/id/legal/privacy-policy",
    ko: "https://louez.io/ko/legal/privacy-policy",
  };
  assert.deepEqual(Object.keys(expected).sort(), [...supportedLocales].sort());
  for (const locale of supportedLocales) {
    assert.equal(louezPrivacyPolicyUrl(locale), expected[locale], locale);
  }
});

test("a language the site does not have falls back to English", () => {
  for (const locale of ["sv", "pt-BR", "", null, undefined]) {
    assert.equal(louezPrivacyPolicyUrl(locale), "https://louez.io/en/legal/privacy-policy");
  }
});

test("Louez Cloud links the site's policy, a standalone instance its own page", () => {
  assert.equal(
    privacyPolicyHref({ standalone: false, locale: "es" }),
    "https://louez.io/es/legal/politica-privacidad",
  );
  assert.equal(privacyPolicyHref({ standalone: true, locale: "es" }), "/privacy");
});

test("in the Louez app, the site's policy opens in the in-app browser", () => {
  const href = privacyPolicyHref({ standalone: false, locale: "fr" });
  assert.deepEqual(routeNativeLink({ href, origin: "https://app.louez.io", download: null }), {
    kind: "external",
    url: href,
  });
});

test("only the privacy page itself is the dashboard's privacy path", () => {
  assert.equal(isDashboardPrivacyPath("/privacy"), true);
  assert.equal(isDashboardPrivacyPath("/privacy/"), true);
  for (const path of ["/privacy-settings", "/privacy/x", "/dashboard/privacy", "/"]) {
    assert.equal(isDashboardPrivacyPath(path), false, path);
  }
});
