import assert from "node:assert/strict";
import { test } from "node:test";

import { NATIVE_APP_POSTHOG_CONFIG, surfacePostHogConfig } from "./posthog-client";

const event = (url: string) => ({
  uuid: "e1",
  event: "$pageview",
  properties: { $current_url: url },
});
const SEARCH = "https://app.louez.io/dashboard/customers?search=Jean";

test("inside the app PostHog records nothing on its own, on every surface", () => {
  for (const isDashboard of [true, false]) {
    const config = surfacePostHogConfig({ isDashboard, isNativeApp: true });
    assert.equal(config.autocapture, false);
    assert.equal(config.rageclick, false);
    assert.equal(config.disable_session_recording, true);
    assert.equal(config.capture_heatmaps, false);
    assert.equal(config.capture_dead_clicks, false);
    assert.equal(config.capture_performance, false);
    assert.equal(config.disable_surveys, true);
    assert.equal(config.disable_product_tours, true);
    assert.equal(config.disable_conversations, true);
    assert.equal(config.disable_web_experiments, true);
    assert.equal(config.before_send, NATIVE_APP_POSTHOG_CONFIG.before_send);
  }
});

test("inside the app an address loses its query string; in a browser only the search is masked", () => {
  const app = surfacePostHogConfig({ isDashboard: true, isNativeApp: true }).before_send;
  const web = surfacePostHogConfig({ isDashboard: true, isNativeApp: false }).before_send;
  assert.ok(typeof app === "function" && typeof web === "function");
  assert.equal(
    app(event(SEARCH))?.properties.$current_url,
    "https://app.louez.io/dashboard/customers",
  );
  assert.equal(
    web(event(SEARCH))?.properties.$current_url,
    "https://app.louez.io/dashboard/customers?search=%3Cmasked%3E",
  );
});

test("the web dashboard keeps its own settings, the website and storefronts theirs", () => {
  const dashboard = surfacePostHogConfig({ isDashboard: true, isNativeApp: false });
  assert.equal(dashboard.cross_subdomain_cookie, false);
  assert.equal(dashboard.autocapture, undefined, "the project's settings decide");
  assert.equal(dashboard.disable_session_recording, undefined);
  const storefront = surfacePostHogConfig({ isDashboard: false, isNativeApp: false });
  assert.equal(storefront.persistence, "memory");
  assert.equal(storefront.autocapture, false);
  assert.equal(storefront.disable_session_recording, true);
});
