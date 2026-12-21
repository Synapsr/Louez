import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PageLoad, isServerError } from "./page-load";
import { fakeTimers } from "./test-timers";

function setup(platform: "ios" | "android") {
  const timers = fakeTimers();
  const events: string[] = [];
  const load = new PageLoad({ platform, settleMs: 300, timers });
  const onLoaded = (url: string) => events.push(`loaded ${url}`);
  // The hook's handlers: the error view shows when a call fails the page.
  const page = {
    loadEnd: (event: { url: string; code?: number }) => load.loadEnd(event, onLoaded),
    error(event: { code: number; description?: string; domain?: string }) {
      if (load.error(event)) events.push("failed");
    },
    httpError(event: { statusCode: number }) {
      if (load.httpError(event)) events.push("failed");
    },
    reset: () => load.reset(),
    get hasFailed() {
      return load.hasFailed;
    },
  };
  return { timers, events, page };
}

const URL = "https://app.louez.io/dashboard";

describe("PageLoad on Android", () => {
  it("never counts a failed load as loaded: end of load, then the error", () => {
    const { timers, events, page } = setup("android");
    // react-native-webview's own order: onLoadEnd (no code), onError, onLoadEnd (with the code).
    assert.equal(page.loadEnd({ url: URL }), true);
    page.error({ code: -6, description: "net::ERR_CONNECTION_REFUSED" });
    assert.equal(page.loadEnd({ url: URL, code: -6 }), false);
    timers.advance(1000);
    assert.deepEqual(events, ["failed"]);
    assert.equal(page.hasFailed, true);
  });

  it("counts a load once no error followed", () => {
    const { timers, events, page } = setup("android");
    page.loadEnd({ url: URL });
    timers.advance(299);
    assert.deepEqual(events, []);
    timers.advance(1);
    assert.deepEqual(events, [`loaded ${URL}`]);
  });

  it("keeps an aborted load (another navigation, a download) as it was", () => {
    const { timers, events, page } = setup("android");
    page.loadEnd({ url: URL });
    page.error({ code: -3, description: "net::ERR_ABORTED" });
    timers.advance(300);
    assert.deepEqual(events, [`loaded ${URL}`]);
  });

  it("fails on a server error of the main document, before its end of load", () => {
    const { timers, events, page } = setup("android");
    page.httpError({ statusCode: 502 });
    assert.equal(page.loadEnd({ url: URL }), false);
    timers.advance(1000);
    assert.deepEqual(events, ["failed"]);
  });

  it("shows a page that is not found or forbidden: the dashboard answered", () => {
    const { timers, events, page } = setup("android");
    page.httpError({ statusCode: 404 });
    page.loadEnd({ url: URL });
    timers.advance(300);
    assert.deepEqual(events, [`loaded ${URL}`]);
  });

  it("counts again after a fresh WebView", () => {
    const { timers, events, page } = setup("android");
    page.error({ code: -2, description: "net::ERR_INTERNET_DISCONNECTED" });
    page.error({ code: -2, description: "net::ERR_INTERNET_DISCONNECTED" });
    page.reset();
    page.loadEnd({ url: URL });
    timers.advance(300);
    assert.deepEqual(events, ["failed", `loaded ${URL}`]);
  });

  it("forgets a pending end of load when reset", () => {
    const { timers, events, page } = setup("android");
    page.loadEnd({ url: URL });
    page.reset();
    timers.advance(1000);
    assert.deepEqual(events, []);
  });
});

describe("PageLoad on iOS", () => {
  it("counts an end of load at once (errors come first there)", () => {
    const { events, page } = setup("ios");
    page.loadEnd({ url: URL });
    assert.deepEqual(events, [`loaded ${URL}`]);
  });

  it("fails before the end of load of a failed page", () => {
    const { events, page } = setup("ios");
    page.error({ code: -1004, domain: "NSURLErrorDomain" });
    page.loadEnd({ url: URL, code: -1004 });
    assert.deepEqual(events, ["failed"]);
  });

  it("ignores a navigation iOS cancelled itself", () => {
    const { events, page } = setup("ios");
    page.error({ code: -999, domain: "NSURLErrorDomain" });
    page.loadEnd({ url: URL });
    assert.deepEqual(events, [`loaded ${URL}`]);
  });
});

describe("isServerError", () => {
  it("is a 5xx", () => {
    assert.equal(isServerError(500), true);
    assert.equal(isServerError(503), true);
    assert.equal(isServerError(404), false);
    assert.equal(isServerError(200), false);
  });
});
