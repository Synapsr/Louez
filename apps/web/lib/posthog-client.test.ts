import assert from "node:assert/strict";
import { mock, test } from "node:test";
import sdk from "posthog-js";

import { NATIVE_APP_POSTHOG_CONFIG, posthog, surfacePostHogConfig } from "./posthog-client";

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

test("a call made before PostHog has started is ignored, without a word in the console", () => {
  const written = mock.method(console, "error", () => {});
  try {
    posthog.capture("$pageview");
    posthog.identify("user_1", { email: "camille@example.test" });
    posthog.reset();
    assert.equal(written.mock.callCount(), 0);

    // The SDK itself answers each of them with an error.
    sdk.capture("$pageview");
    sdk.identify("user_1");
    sdk.reset();
    assert.equal(written.mock.callCount(), 3);
  } finally {
    written.mock.restore();
  }
});

test("once PostHog has started, each call reaches it as it is", () => {
  const capture = mock.method(sdk, "capture", () => undefined);
  const reset = mock.method(sdk, "reset", () => {});
  sdk.__loaded = true;
  try {
    posthog.capture("home_next_step_viewed", { step: "firstProduct" });
    posthog.reset();
    assert.deepEqual(capture.mock.calls[0]?.arguments, [
      "home_next_step_viewed",
      { step: "firstProduct" },
    ]);
    assert.equal(capture.mock.calls[0]?.this, sdk);
    assert.equal(reset.mock.callCount(), 1);
  } finally {
    sdk.__loaded = false;
    capture.mock.restore();
    reset.mock.restore();
  }
});
