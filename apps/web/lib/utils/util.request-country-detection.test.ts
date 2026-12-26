import assert from "node:assert/strict";
import { test } from "node:test";

import { SUPPORTED_COUNTRIES } from "@louez/utils/countries";
import { storeRegions } from "@louez/utils/store-regions";

import { detectCountryFromRequestHeaders } from "./util.request-country-detection";

test("detects the country from Cloudflare headers", () => {
  const headers = new Headers({ "cf-ipcountry": "be" });

  assert.deepEqual(detectCountryFromRequestHeaders(headers, SUPPORTED_COUNTRIES), {
    country: "BE",
    source: "cf-ipcountry",
  });
});

test("falls through invalid values to another supported geo header", () => {
  const headers = new Headers({
    "cf-ipcountry": "XX",
    "x-vercel-ip-country": "DE",
  });

  assert.deepEqual(detectCountryFromRequestHeaders(headers, SUPPORTED_COUNTRIES), {
    country: "DE",
    source: "x-vercel-ip-country",
  });
});

test("supports CloudFront country headers", () => {
  const headers = new Headers({ "cloudfront-viewer-country": "CA" });

  assert.deepEqual(detectCountryFromRequestHeaders(headers, SUPPORTED_COUNTRIES), {
    country: "CA",
    source: "cloudfront-viewer-country",
  });
});

test("ignores missing and unsupported countries", () => {
  assert.equal(
    detectCountryFromRequestHeaders(new Headers({ "cf-ipcountry": "XX" }), SUPPORTED_COUNTRIES),
    null,
  );
});

test("a country the instance does not offer is not detected", () => {
  const headers = new Headers({ "cf-ipcountry": "RU" });
  const offered = (cloud: boolean) =>
    detectCountryFromRequestHeaders(headers, storeRegions({ cloud }).countries)?.country ?? null;

  assert.equal(offered(false), "RU");
  assert.equal(offered(true), null);
});
