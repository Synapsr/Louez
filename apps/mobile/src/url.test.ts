import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseUrl } from "./url";

describe("parseUrl", () => {
  it("reads a plain https address", () => {
    assert.deepEqual(parseUrl("https://App.Louez.io/dashboard/x?y=1#z"), {
      scheme: "https",
      host: "app.louez.io",
      hostname: "app.louez.io",
      origin: "https://app.louez.io",
      path: "/dashboard/x",
      rest: "?y=1#z",
    });
    assert.equal(parseUrl("https://app.louez.io")?.path, "/");
  });

  it("keeps a port, drops the scheme's default one and an empty one", () => {
    assert.equal(
      parseUrl("https://staging.louez.io:8443/x")?.origin,
      "https://staging.louez.io:8443",
    );
    assert.equal(parseUrl("https://app.louez.io:443/x")?.origin, "https://app.louez.io");
    assert.equal(parseUrl("http://localhost:3000/x")?.origin, "http://localhost:3000");
    assert.equal(parseUrl("http://localhost:80/")?.origin, "http://localhost");
    const empty = parseUrl("https://checkout.stripe.com:/c/pay");
    assert.equal(empty?.hostname, "checkout.stripe.com");
    assert.equal(empty?.origin, "https://checkout.stripe.com");
    assert.equal(parseUrl("https://app.louez.io:0443/")?.origin, "https://app.louez.io");
  });

  it("refuses a port that is not one", () => {
    for (const url of [
      "https://app.louez.io:65536/",
      "https://app.louez.io:443x/",
      "https://app.louez.io:-1/",
      "https://app.louez.io:123456/",
    ]) {
      assert.equal(parseUrl(url), null, url);
    }
  });

  it("compares hosts without a trailing dot, but keeps it in the origin", () => {
    const dotted = parseUrl("https://checkout.stripe.com./c/pay");
    assert.equal(dotted?.hostname, "checkout.stripe.com");
    // A browser gives it its own origin (no cookies of the dashboard).
    assert.equal(parseUrl("https://app.louez.io./dashboard")?.origin, "https://app.louez.io.");
    assert.equal(parseUrl("https://checkout.stripe.com.:443/")?.hostname, "checkout.stripe.com");
  });

  it("refuses user info in a web address", () => {
    for (const url of [
      "https://user@app.louez.io/",
      "https://a@b@checkout.stripe.com/c/pay",
      "https://app.louez.io@evil.example/",
      "https://:@app.louez.io/",
    ]) {
      assert.equal(parseUrl(url), null, url);
    }
  });

  it("refuses a backslash, which a browser reads as a slash", () => {
    for (const url of [
      "https://evil.example\\@app.louez.io/dashboard",
      "https://app.louez.io\\.evil.example/",
      "https://checkout.stripe.com\\x",
      "https://app.louez.io/dashboard\\..\\x",
    ]) {
      assert.equal(parseUrl(url), null, url);
    }
  });

  it("refuses control characters, which a browser strips", () => {
    for (const url of [
      "https://checkout.stripe\t.com/c/pay",
      "https://checkout.stripe\n.com/",
      "https://app.louez.io/\u0000x",
      "https://app.louez.io/\u007f",
      "mailto:a\r\nb@example.com",
    ]) {
      assert.equal(parseUrl(url), null, JSON.stringify(url));
    }
    assert.equal(parseUrl("  https://app.louez.io/x \n")?.path, "/x");
  });

  it("refuses a host a browser would rewrite", () => {
    for (const url of [
      "https://checkout%2Estripe.com/c/pay",
      "https://checkout\uff0estripe.com/c/pay",
      "https://CHECKOUT.stripe.com\u3002/",
      "https://ex ample.com/",
      "https:checkout.stripe.com/c/pay",
      "https:/checkout.stripe.com/c/pay",
      "https:///checkout.stripe.com/c/pay",
      "https:////checkout.stripe.com/c/pay",
      "https:///",
      "https://",
    ]) {
      assert.equal(parseUrl(url), null, url);
    }
  });

  it("reads IPv6 literals", () => {
    assert.equal(parseUrl("http://[::1]:3000/x")?.origin, "http://[::1]:3000");
    assert.equal(parseUrl("http://[::1]/x")?.hostname, "[::1]");
  });

  it("reads other schemes without a host", () => {
    assert.deepEqual(parseUrl("mailto:a@example.com?subject=x"), {
      scheme: "mailto",
      host: "",
      hostname: "",
      origin: "",
      path: "a@example.com",
      rest: "?subject=x",
    });
    assert.equal(parseUrl("tel:+33600000000")?.scheme, "tel");
    assert.equal(parseUrl("webcal://app.louez.io/api/calendar/ics")?.hostname, "app.louez.io");
    assert.equal(parseUrl("not a url"), null);
  });
});
