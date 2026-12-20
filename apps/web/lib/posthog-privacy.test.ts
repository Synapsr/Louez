import assert from "node:assert/strict";
import { test } from "node:test";

import { analyticsUrlPrivacy, sanitizeAnalyticsUrl, sanitizeProperties } from "./posthog-privacy";

const SEARCH = "https://app.louez.io/dashboard/customers?search=jean.dupont%40mail.fr&page=2#top";

test("inside the app an address keeps neither its query string nor its fragment", () => {
  assert.equal(sanitizeAnalyticsUrl(SEARCH, "strip"), "https://app.louez.io/dashboard/customers");
  assert.equal(
    sanitizeAnalyticsUrl("/dashboard/customers?q=Jean", "strip"),
    "/dashboard/customers",
  );
  assert.equal(sanitizeAnalyticsUrl("/dashboard#customer", "strip"), "/dashboard");
  assert.equal(sanitizeAnalyticsUrl("$direct", "strip"), "$direct");
});

test("in a browser only what was typed in a dashboard search box is masked", () => {
  assert.equal(
    sanitizeAnalyticsUrl(SEARCH, "mask-dashboard-search"),
    "https://app.louez.io/dashboard/customers?search=%3Cmasked%3E&page=2#top",
  );
  assert.equal(
    sanitizeAnalyticsUrl(
      "/dashboard/reservations?q=Dupont&status=pending",
      "mask-dashboard-search",
    ),
    "/dashboard/reservations?q=%3Cmasked%3E&status=pending",
  );
  // Nothing to mask: the address is kept as it is.
  assert.equal(
    sanitizeAnalyticsUrl("https://app.louez.io/dashboard?tab=week", "mask-dashboard-search"),
    "https://app.louez.io/dashboard?tab=week",
  );
  // A storefront's or the website's own search is no renter's data.
  assert.equal(
    sanitizeAnalyticsUrl("https://velo.louez.io/catalog?search=tandem", "mask-dashboard-search"),
    "https://velo.louez.io/catalog?search=tandem",
  );
  assert.equal(sanitizeAnalyticsUrl("$direct", "mask-dashboard-search"), "$direct");
});

test("every address of an event is cleaned, person properties and nested ones included", () => {
  const send = analyticsUrlPrivacy("strip");
  const event = send({
    uuid: "e1",
    event: "$pageview",
    properties: {
      $current_url: SEARCH,
      $pathname: "/dashboard/customers",
      $referrer: "https://app.louez.io/dashboard?search=Jean",
      $referring_domain: "app.louez.io",
      $initial_person_info: { r: "$direct", u: SEARCH },
      returnUrl: "/dashboard/customers?search=Jean",
      title: "Clients",
      amount_cents: 1200,
      at: new Date(0),
    },
    $set: { $current_url: SEARCH, email: "owner@store.fr" },
    $set_once: { $initial_current_url: SEARCH },
  });
  assert.ok(event);
  assert.equal(event.properties.$current_url, "https://app.louez.io/dashboard/customers");
  assert.equal(event.properties.$pathname, "/dashboard/customers");
  assert.equal(event.properties.$referrer, "https://app.louez.io/dashboard");
  assert.equal(event.properties.$referring_domain, "app.louez.io");
  assert.deepEqual(event.properties.$initial_person_info, {
    r: "$direct",
    u: "https://app.louez.io/dashboard/customers",
  });
  assert.equal(event.properties.returnUrl, "/dashboard/customers");
  assert.equal(event.properties.title, "Clients");
  assert.equal(event.properties.amount_cents, 1200);
  assert.ok(event.properties.at instanceof Date, "a date stays a date");
  assert.deepEqual(event.$set, {
    $current_url: "https://app.louez.io/dashboard/customers",
    email: "owner@store.fr",
  });
  assert.deepEqual(event.$set_once, {
    $initial_current_url: "https://app.louez.io/dashboard/customers",
  });
});

test("an event another step dropped stays dropped", () => {
  assert.equal(analyticsUrlPrivacy("strip")(null), null);
});

test("arrays of addresses are cleaned too", () => {
  assert.deepEqual(sanitizeProperties({ urls: [SEARCH, "plain"] }, "strip"), {
    urls: ["https://app.louez.io/dashboard/customers", "plain"],
  });
});
