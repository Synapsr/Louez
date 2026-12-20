import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { StrictMode, createElement } from "react";
import { NextIntlClientProvider } from "next-intl";
import { mount, pointerClick } from "@/lib/testing/dom";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import type { PostHog } from "posthog-js";
import { readCookie } from "@/lib/acquisition/attribution-values";
import { DEMO_SIGNUP_COOKIE, DEMO_SIGNUP_TTL, demoSignupProperties } from "./browser-attribution";

const posthog = {
  init: (..._args: Parameters<PostHog["init"]>) => {
    throw new Error("Missing test transport");
  },
};
mock.module("posthog-js", { defaultExport: posthog });
let startBrowserAnalytics: typeof import("./browser-analytics").startBrowserAnalytics;
before(async () => {
  ({ startBrowserAnalytics } = await import("./browser-analytics"));
});

const key = "test-project";
const run = crypto.randomUUID();
const enter = () =>
  window.history.replaceState(
    null,
    "",
    `/demo?locale=fr&ref_page=%2Ffr&ref_cta=home_hero_demo#ph_distinct_id=site-visitor&demo_run_id=${run}&keep=1`,
  );
const signup = {
  event: "demo_signup_clicked",
  from: "dashboard",
  placement: "completed",
  screen: "detail",
} as const;

function intercept(optedOut = false) {
  const capture = mock.fn();
  const init = mock.method(posthog, "init", () => ({
    capture,
    has_opted_out_capturing: () => optedOut,
  }));
  return { init, capture };
}

afterEach(() => {
  mock.restoreAll();
  window.localStorage.clear();
  document.cookie = `${DEMO_SIGNUP_COOKIE}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure`;
  Reflect.deleteProperty(navigator, "globalPrivacyControl");
  Reflect.deleteProperty(navigator, "doNotTrack");
});

test("one run joins the site, picker, booking, owner actions and explicit signup", () => {
  enter();
  const { init, capture } = intercept();
  const send = startBrowserAnalytics(key);
  assert.ok(send);
  assert.equal(window.location.hash, "#keep=1");
  const [project, config, name] = init.mock.calls[0].arguments;
  assert.equal(project, key);
  assert.equal(name, "browserDemo");
  assert.deepEqual(config?.bootstrap, { distinctID: "site-visitor", isIdentifiedID: false });
  assert.equal(config?.autocapture, false);
  assert.equal(config?.capture_pageview, false);
  assert.equal(config?.disable_session_recording, true);
  assert.equal(config?.respect_dnt, true);
  send("fr", undefined, { event: "demo_picker_viewed" });
  send("fr", undefined, { event: "demo_trade_selected", vertical: "velo", selection: "random" });
  send("fr", "velo", { event: "demo_started" });
  for (const step of [
    "cart_item_added",
    "checkout_started",
    "checkout_confirm",
    "booking_created",
    "dashboard_opened",
    "pickup",
    "return",
  ] as const) {
    send("fr", "velo", { event: "demo_step", step });
  }
  assert.equal(readCookie(document.cookie, DEMO_SIGNUP_COOKIE), undefined);
  send("fr", "velo", signup);
  assert.equal(capture.mock.callCount(), 11);
  for (const {
    arguments: [event, properties],
  } of capture.mock.calls) {
    assert.match(event, /^demo_/);
    assert.equal(properties.demo_run_id, run);
    assert.equal(properties.demo_version, "browser");
    assert.equal(properties.ref_page, "/fr");
    assert.equal(properties.ref_cta, "home_hero_demo");
    if (event !== "demo_picker_viewed") {
      assert.equal(properties.selection, "random");
      assert.equal(properties.vertical, "velo");
    }
  }
  assert.deepEqual(capture.mock.calls.at(-1)?.arguments[2], {
    send_instantly: true,
    transport: "sendBeacon",
  });
  assert.deepEqual(demoSignupProperties(readCookie(document.cookie, DEMO_SIGNUP_COOKIE)), {
    demo_version: "browser",
    demo_run_id: run,
    demo_vertical: "velo",
    demo_signup_placement: "completed",
  });
});

test("a known app identity wins, while a direct trade and a subsequent choice share the run", () => {
  enter();
  window.localStorage.setItem(`ph_${key}_posthog`, JSON.stringify({ distinct_id: "existing" }));
  const { init, capture } = intercept();
  const send = startBrowserAnalytics(key);
  assert.ok(send);
  assert.equal(init.mock.calls[0].arguments[1]?.bootstrap, undefined);
  send("en", "ski", { event: "demo_started" });
  send("en", undefined, {
    event: "demo_trade_selected",
    selection: "manual",
    vertical: "evenementiel",
  });
  send("en", "evenementiel", { event: "demo_started" });
  send("en", "evenementiel", { event: "demo_exited", screen: "shop" });
  assert.equal(capture.mock.calls[0].arguments[1].selection, "direct");
  assert.equal(capture.mock.calls[2].arguments[1].selection, "manual");
  assert.equal(capture.mock.calls[3].arguments[1].demo_run_id, run);
  assert.equal(readCookie(document.cookie, DEMO_SIGNUP_COOKIE), undefined);
});

test("a missing key, DNT and GPC still remove attribution fragments without loading analytics", () => {
  const { init } = intercept();
  enter();
  assert.equal(startBrowserAnalytics(), undefined);
  assert.equal(window.location.hash, "#keep=1");
  for (const [name, value] of [
    ["doNotTrack", "1"],
    ["globalPrivacyControl", true],
  ] as const) {
    enter();
    Object.defineProperty(navigator, name, { configurable: true, value });
    assert.equal(startBrowserAnalytics(key), undefined);
    assert.equal(window.location.hash, "#keep=1");
    Reflect.deleteProperty(navigator, name);
  }
  assert.equal(init.mock.callCount(), 0);
});

test("a PostHog opt-out also skips the signup cookie", () => {
  enter();
  const { capture } = intercept(true);
  startBrowserAnalytics(key)?.("fr", "velo", signup);
  assert.equal(capture.mock.callCount(), 0);
  assert.equal(readCookie(document.cookie, DEMO_SIGNUP_COOKIE), undefined);
});

test("untrusted URLs and malformed or stale signup cookies cannot inject analytics properties", () => {
  window.history.replaceState(
    null,
    "",
    "/demo?ref_cta=bad&ref_page=/person@example.com#demo_run_id=bad",
  );
  const { capture } = intercept();
  startBrowserAnalytics(key)?.("fr", "ski", { event: "demo_started" });
  const data = capture.mock.calls[0].arguments[1];
  assert.ok(!("ref_page" in data || "ref_cta" in data));
  assert.match(data.demo_run_id, /^[0-9a-f-]{36}$/);
  const now = Date.now();
  const value = {
    demo_run_id: run,
    demo_signup_placement: "banner",
    demo_vertical: "ski",
    clicked_at: now,
    store_id: "untrusted",
  };
  const encoded = encodeURIComponent(JSON.stringify(value));
  assert.ok(!("store_id" in demoSignupProperties(encoded, now)));
  assert.deepEqual(demoSignupProperties(encoded, now + DEMO_SIGNUP_TTL * 1000 + 1), {});
  assert.deepEqual(demoSignupProperties(encoded, now - 1), {});
  for (const bad of [
    undefined,
    "%",
    "{}",
    encoded.replace("ski", "x"),
    encoded.replace("banner", "y"),
    "x".repeat(513),
  ]) {
    assert.deepEqual(demoSignupProperties(bad), {});
  }
});

test("the picker and catalog mount once each in Strict Mode and the signup CTA keeps the run", async () => {
  const { useBrowserDemoAnalytics } = await import("@/components/demo/use-browser-demo-analytics");
  const config = publicEnvSchema.parse({
    NEXT_PUBLIC_APP_URL: "https://shop.test",
    NEXT_PUBLIC_APP_DOMAIN: "shop.test",
    NEXT_PUBLIC_POSTHOG_KEY: key,
  });
  const DemoButton = ({ picker }: { picker: boolean }) => {
    const track = useBrowserDemoAnalytics(picker ? undefined : "velo");
    return createElement("button", {
      onClick: () =>
        track(
          picker ? { event: "demo_trade_selected", selection: "manual", vertical: "velo" } : signup,
        ),
    });
  };
  enter();
  const { init, capture } = intercept();
  for (const picker of [true, false]) {
    const page = mount(
      createElement(
        StrictMode,
        {},
        createElement(PublicEnvProvider, {
          config,
          children: createElement(NextIntlClientProvider, {
            locale: "fr",
            messages: {},
            children: createElement(DemoButton, { picker }),
          }),
        }),
      ),
    );
    const link = page.container.querySelector("button");
    assert.ok(link);
    pointerClick(link);
    page.unmount();
  }
  assert.equal(init.mock.callCount(), 1);
  assert.deepEqual(
    capture.mock.calls.map((call) => call.arguments[0]),
    ["demo_picker_viewed", "demo_trade_selected", "demo_started", "demo_signup_clicked"],
  );
  assert.ok(capture.mock.calls.every((call) => call.arguments[1].demo_run_id === run));
});
