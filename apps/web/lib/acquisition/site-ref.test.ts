import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  parseSiteRefCookie,
  readSiteRefCookie,
  serializeSiteRef,
  siteRefEventProperties,
  siteRefFromSearchParams,
  siteRefPersonProperties,
} from "./site-ref";

// The query the louez.io site adds to a link towards the app (PostHogAcquisitionBridge).
const fromSite = (query: string) => siteRefFromSearchParams(new URLSearchParams(query));

describe("site page and button", () => {
  test("a link from the site gives its page, its button and the utm it carries", () => {
    assert.deepEqual(
      fromSite("ref_page=%2Ffr&ref_cta=home_hero&utm_source=google&utm_campaign=fr-search&x=1"),
      { ref_page: "/fr", ref_cta: "home_hero", utm_source: "google", utm_campaign: "fr-search" },
    );
    // The page alone, or the button alone, is enough.
    assert.deepEqual(fromSite("ref_cta=site_to_app_link"), { ref_cta: "site_to_app_link" });
  });

  test("any other arrival gives nothing, and nothing unchecked is kept", () => {
    assert.equal(fromSite("utm_source=google&utm_medium=cpc"), null);
    assert.equal(fromSite(""), null);
    // A page keeps its path only; a button is a name, never an address or a sentence.
    assert.deepEqual(fromSite("ref_page=%2Ffr%3Femail%3Dx&ref_cta=jane%40example.com"), {
      ref_page: "/fr",
    });
    assert.equal(fromSite("ref_page=https%3A%2F%2Fevil.example&ref_cta=two%20words"), null);
    assert.deepEqual(fromSite("ref_cta=home_hero&utm_term=jane%2540example.com"), {
      ref_cta: "home_hero",
    });
  });

  test("the cookie, as a Cookie header carries it, reads back what was kept", () => {
    const ref = { ref_page: "/fr/tarifs", ref_cta: "pricing_block_usage", utm_source: "google" };
    // Next writes a cookie's value percent-encoded once.
    const header = `other=1; louez_site_ref=${encodeURIComponent(serializeSiteRef(ref))}`;
    assert.deepEqual(readSiteRefCookie(new Headers({ cookie: header })), ref);
    assert.equal(readSiteRefCookie(new Headers()), null);
    assert.equal(parseSiteRefCookie("%E0%A4%A"), null);
    assert.equal(parseSiteRefCookie("x".repeat(3000)), null);
  });

  test("the event carries site_ref_*, the person keeps the first page and button", () => {
    const ref = { ref_page: "/fr", ref_cta: "home_hero", utm_medium: "cpc" };
    assert.deepEqual(siteRefEventProperties(ref), {
      site_ref_page: "/fr",
      site_ref_cta: "home_hero",
      site_ref_utm_medium: "cpc",
    });
    assert.deepEqual(siteRefPersonProperties(ref), {
      first_site_ref_page: "/fr",
      first_site_ref_cta: "home_hero",
    });
    assert.deepEqual(siteRefEventProperties(null), {});
    assert.deepEqual(siteRefPersonProperties(null), {});
  });
});
