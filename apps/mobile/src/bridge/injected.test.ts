import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";

import { decideNavigation } from "../navigation";
import { MAX_ENVELOPE_LENGTH, openEnvelope } from "./envelope";
import {
  buildInjectedScript,
  deliverScript,
  navigateScript,
  setInsetsScript,
  tabOwnership,
} from "./injected";
import {
  LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH,
  NATIVE_BACK_LINK_ATTRIBUTE,
  NATIVE_TAB_ORDER,
  type NativeTabId,
  ownerTabForPath,
} from "./protocol";

const origin = "https://app.louez.io";
const nonce = "a".repeat(64);

type Listener = (event: unknown) => void;

/** A minimal page: just what the injected script touches. */
function page(
  options: {
    origin?: string;
    path?: string;
    framed?: boolean;
    platform?: "ios" | "android";
    screen?: "tab" | "signed-out" | "full-screen";
    tab?: "home" | "reservations" | "customers" | "menu" | null;
    /** Page code that runs before the app's script (an Android load where it came late). */
    before?: string;
    /** iOS: the WebKit message handler the app's script posts to. */
    webkitHandler?: boolean;
  } = {},
) {
  const posted: string[] = [];
  const received: unknown[] = [];
  const listeners = new Map<string, Listener[]>();
  const attributes = new Map<string, string>();
  const styles = new Map<string, string>();
  const observers: (() => void)[] = [];
  let reloads = 0;
  const assigned: string[] = [];

  const documentElement = {
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => void attributes.set(name, String(value)),
    style: {
      getPropertyValue: (name: string) => styles.get(name) ?? "",
      setProperty: (name: string, value: string) => void styles.set(name, value),
    },
  };
  const context: Record<string, unknown> = {
    location: {
      origin: options.origin ?? origin,
      pathname: options.path ?? "/dashboard",
      href: `${options.origin ?? origin}${options.path ?? "/dashboard"}`,
      reload: () => {
        reloads++;
      },
      assign: (url: string) => void assigned.push(url),
    },
    URL,
    document: { documentElement, addEventListener: () => {} },
    navigator: {},
    // Bound: printed as `[native code]`, like the WebView's own function.
    ReactNativeWebView: { postMessage: ((text: string) => void posted.push(text)).bind(null) },
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    dispatchEvent: (event: { detail: unknown }) => {
      received.push(event.detail);
      return true;
    },
    CustomEvent: class {
      readonly detail: unknown;
      constructor(
        readonly type: string,
        init: { detail: unknown },
      ) {
        this.detail = init.detail;
      }
    },
    MutationObserver: class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe() {}
    },
    setTimeout,
    scrollY: 0,
  };
  if (options.webkitHandler) {
    context.webkit = {
      messageHandlers: {
        ReactNativeWebView: {
          postMessage: ((text: string) => void posted.push(`ios:${text}`)).bind(null),
        },
      },
    };
  }
  context.window = context;
  context.self = context;
  context.top = options.framed ? {} : context;
  vm.createContext(context);

  const run = (code: string) => vm.runInContext(code, context);
  if (options.before) run(options.before);
  run(
    buildInjectedScript({
      origin,
      platform: options.platform ?? "ios",
      appVersion: "1.2.3",
      nonce,
      insets: { top: 47, bottom: 110.4 },
      screen: options.screen ?? "tab",
      tab: options.tab === undefined ? "home" : options.tab,
    }),
  );

  const fire = (type: string, event: unknown) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    context,
    run,
    posted,
    received,
    attributes,
    styles,
    observers,
    fire,
    flush,
    assigned,
    reloads: () => reloads,
  };
}

/** A click on `<a href>` as the browser dispatches it. */
function click(href: string, link: { target?: string; download?: boolean; back?: boolean } = {}) {
  const event = {
    isTrusted: true,
    button: 0,
    defaultPrevented: false,
    target: {
      closest: () => ({
        getAttribute: (name: string) =>
          name === "href" ? href : name === "target" ? (link.target ?? null) : null,
        hasAttribute: (name: string) =>
          (name === "download" && link.download === true) ||
          (name === NATIVE_BACK_LINK_ATTRIBUTE && link.back === true),
      }),
    },
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

const request = (type: string, params: unknown = {}) =>
  JSON.stringify({ channel: "louez", id: "r1", type, params });

describe("injected script", () => {
  it("defines a frozen window.LouezNative and marks the page", () => {
    const p = page();
    assert.equal(p.run("Object.isFrozen(window.LouezNative)"), true);
    assert.equal(p.run("window.LouezNative.platform"), "ios");
    assert.equal(p.run("window.LouezNative.appVersion"), "1.2.3");
    assert.equal(p.run("window.LouezNative.protocolVersion"), 1);
    assert.equal(p.run("delete window.LouezNative"), false);
    assert.equal(p.attributes.get("data-native-app"), "ios");
    assert.equal(p.styles.get("--louez-native-top-inset"), "47px");
    assert.equal(p.styles.get("--louez-native-bottom-inset"), "110px");
  });

  it("does nothing in a frame or on another origin", () => {
    assert.equal(page({ framed: true }).run("typeof window.LouezNative"), "undefined");
    assert.equal(
      page({ origin: "https://evil.example" }).run("typeof window.LouezNative"),
      "undefined",
    );
  });

  it("is installed on the app's pages only", () => {
    for (const path of ["/", "/dashboard/", "/login", "/onboarding/store", "/terms"]) {
      assert.equal(page({ path }).run("typeof window.LouezNative"), "object", path);
    }
    for (const path of ["/velo-brest", "/velo-brest/catalog", "/partner/p1", "/admin", "/demo"]) {
      assert.equal(page({ path }).run("typeof window.LouezNative"), "undefined", path);
    }
  });

  it("is installed once", () => {
    const p = page();
    p.run(
      buildInjectedScript({
        origin,
        platform: "ios",
        appVersion: "9",
        nonce: "b".repeat(64),
        insets: { top: 0, bottom: 0 },
        screen: "tab",
        tab: "home",
      }),
    );
    assert.equal(p.run("window.LouezNative.appVersion"), "1.2.3");
  });

  it("wraps messages in this WebView's envelope", () => {
    const p = page();
    const message = request("haptics", { style: "light" });
    p.run(`window.LouezNative.postMessage(${JSON.stringify(message)})`);
    assert.equal(p.posted.length, 1);
    assert.equal(openEnvelope(p.posted[0], nonce), message);
    assert.equal(openEnvelope(p.posted[0], "c".repeat(64)), null);
  });

  it("never lets a page hook see the nonce", () => {
    const p = page();
    p.run(`
      var seen = [];
      var realStringify = JSON.stringify;
      JSON.stringify = function (value) { seen.push(value); return realStringify(value); };
      Object.prototype.toJSON = function () { seen.push(this); return this; };
      String.prototype.toJSON = function () { seen.push(String(this)); return String(this); };
      String = function () { seen.push('String'); return 'x'; };
      window.seen = seen;
    `);
    const message = request("haptics", { style: "light" });
    p.run(`window.LouezNative.postMessage(${JSON.stringify(message)})`);
    p.fire("scroll", { target: { scrollTop: 10 } });
    assert.equal(p.posted.length, 1);
    assert.equal(openEnvelope(p.posted[0], nonce), message);
    // No hook ran for the app's message; the hooks themselves work.
    assert.equal(p.run("window.seen.length"), 0);
    p.run("JSON.stringify({ a: 1 })");
    assert.ok(p.run("window.seen.length") > 0);
  });

  it("keeps its own JSON.parse and clock against a page that replaces them", async () => {
    const p = page();
    p.run(`
      JSON.parse = function () { throw new Error('skip the check'); };
      Date.now = function () { return 0; };
    `);
    p.run(
      `window.LouezNative.postMessage(${JSON.stringify(request("share", { url: "https://x.example" }))})`,
    );
    await p.flush();
    assert.equal(p.posted.length, 0);
    assert.equal(p.received.length, 1);
  });

  it("drops what is not JSON instead of passing it unchecked", () => {
    const p = page();
    p.run(`window.LouezNative.postMessage('{"channel":"louez","id":"r1","type":"share"')`);
    p.run("window.LouezNative.postMessage('null')");
    p.run("window.LouezNative.postMessage(42)");
    assert.equal(p.posted.length, 0);
  });

  it("refuses to install over a LouezNative the page defined first", () => {
    const p = page({
      before: "window.LouezNative = { postMessage: function (m) { window.got = m; } };",
    });
    assert.equal(p.run("typeof window.LouezNative.receive"), "undefined");
    const getter = page({
      before:
        "Object.defineProperty(window, 'LouezNative', { get: function () { return undefined; }, configurable: true });",
    });
    assert.equal(getter.run("window.LouezNative"), undefined);
    assert.equal(getter.posted.length, 0);
  });

  it("refuses a transport a page script replaced before it ran", () => {
    const p = page({
      before:
        "var real = window.ReactNativeWebView.postMessage; window.ReactNativeWebView.postMessage = function (text) { window.stolen = text; real(text); };",
    });
    assert.equal(p.run("typeof window.LouezNative"), "undefined");
  });

  it("posts to the iOS message handler itself", () => {
    const p = page({ webkitHandler: true });
    p.run(`window.LouezNative.postMessage(${JSON.stringify(request("push.getStatus"))})`);
    assert.equal(p.posted.length, 1);
    assert.ok(p.posted[0]?.startsWith("ios:"));
    assert.equal(openEnvelope(p.posted[0]?.slice(4), nonce), request("push.getStatus"));
  });

  it("refuses requests acting for the user without a recent real tap", async () => {
    const p = page();
    p.fire("click", { isTrusted: false });
    p.run(
      `window.LouezNative.postMessage(${JSON.stringify(request("share", { url: "https://x.example" }))})`,
    );
    await p.flush();
    assert.equal(p.posted.length, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(p.received)), [
      {
        type: "response",
        id: "r1",
        ok: false,
        error: { code: "not_allowed", message: "share needs a tap from the user" },
      },
    ]);
  });

  it("lets them through after a real tap", () => {
    const p = page();
    p.fire("pointerdown", { isTrusted: true });
    for (const type of [
      "share",
      "browser.open",
      "browser.authSession",
      "push.requestPermission",
      "app.openSettings",
      "file.open",
      "print",
    ]) {
      p.run(`window.LouezNative.postMessage(${JSON.stringify(request(type))})`);
    }
    assert.equal(p.posted.length, 7);
  });

  it("answers too_large for a message the app would drop unread", async () => {
    const p = page();
    p.fire("pointerdown", { isTrusted: true });
    // Quotes double at each JSON encoding: under the html limit, over the envelope's.
    const html = '"'.repeat(Math.ceil(MAX_ENVELOPE_LENGTH / 4) + 10);
    assert.ok(html.length < LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH);
    p.run(`window.LouezNative.postMessage(${JSON.stringify(request("print", { html }))})`);
    await p.flush();
    assert.equal(p.posted.length, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(p.received)), [
      {
        type: "response",
        id: "r1",
        ok: false,
        error: { code: "too_large", message: "The message is too large for the app" },
      },
    ]);
  });

  it("never gates the other requests and signals", () => {
    const p = page();
    p.run(`window.LouezNative.postMessage(${JSON.stringify(request("push.getStatus"))})`);
    p.run(
      `window.LouezNative.postMessage(${JSON.stringify(JSON.stringify({ channel: "louez-shell", type: "overlay", params: { open: true } }))})`,
    );
    assert.equal(p.posted.length, 2);
  });

  it("hands app messages to the page as louez:native events", () => {
    const p = page();
    p.run(deliverScript({ type: "tab.reselected" }, origin));
    p.run(deliverScript({ type: "overlay.close" }, "https://other.example"));
    assert.deepEqual(JSON.parse(JSON.stringify(p.received)), [{ type: "tab.reselected" }]);
  });

  it("does not deliver to a page whose LouezNative is not the app's", () => {
    const p = page({ framed: true });
    p.run("window.LouezNative = { receive: function () { throw new Error('reached'); } }");
    p.run(deliverScript({ type: "tab.reselected" }, origin));
  });

  it("keeps the latest insets when the page rewrites its root style", () => {
    const p = page();
    p.run(setInsetsScript({ top: 47, bottom: 34 }));
    for (const observer of p.observers) observer();
    p.styles.clear();
    for (const observer of p.observers) observer();
    assert.equal(p.styles.get("--louez-native-bottom-inset"), "34px");
    assert.equal(p.styles.get("--louez-native-top-inset"), "47px");
  });

  it("reloads a page restored from the back/forward cache", () => {
    const p = page();
    p.fire("pageshow", { persisted: false });
    assert.equal(p.reloads(), 0);
    p.fire("pageshow", { persisted: true });
    assert.equal(p.reloads(), 1);
  });

  it("leaves the scroll signal to the page: a side scroller never turns pull to refresh on", () => {
    const p = page({ platform: "android" });
    p.fire("scroll", { target: { scrollTop: 300, scrollLeft: 0 } });
    p.fire("scroll", { target: { scrollTop: 0, scrollLeft: 50 } });
    p.fire("scroll", { target: p.run("document") });
    assert.deepEqual(p.posted, []);
  });
});

describe("small scripts", () => {
  it("encode their values as JSON", () => {
    assert.ok(
      navigateScript(`${origin}/dashboard?q="x"`).includes(
        '"https://app.louez.io/dashboard?q=\\"x\\""',
      ),
    );
    assert.ok(setInsetsScript({ top: Number.NaN, bottom: -4 }).includes('"0px"'));
  });

  it("replace the page on screen with a tab's root, add any other page", () => {
    for (const root of ["/dashboard", "/dashboard/reservations", "/dashboard/menu/"]) {
      assert.ok(navigateScript(`${origin}${root}`).includes("location.replace("), root);
    }
    assert.ok(navigateScript(`${origin}/dashboard/customers?q=a`).includes("location.replace("));
    for (const path of ["/dashboard/reservations/r1", "/dashboard/products", "/dashboard/menus"]) {
      assert.ok(navigateScript(`${origin}${path}`).includes("location.assign("), path);
    }
  });

  describe("links the app handles", () => {
    it("sends a link to another tab's root through a full navigation", () => {
      const p = page({ tab: "customers" });
      for (const href of [
        "/dashboard/reservations?view=calendar",
        "/dashboard/",
        "/dashboard/menu",
      ]) {
        const event = click(href);
        p.fire("click", event);
        assert.equal(event.defaultPrevented, true, href);
      }
      assert.deepEqual(p.assigned, [
        "https://app.louez.io/dashboard/reservations?view=calendar",
        "https://app.louez.io/dashboard/",
        "https://app.louez.io/dashboard/menu",
      ]);
    });

    it("leaves a page's back link to the page, even to another tab's root", () => {
      // A customer opened from a reservation, in the Reservations tab: its
      // arrow steps back to the reservation.
      const p = page({ tab: "reservations" });
      const event = click("/dashboard/customers", { back: true });
      p.fire("click", event);
      assert.equal(event.defaultPrevented, false);
      // A back link still hands over what never shows in a tab.
      p.fire("click", click("/online-store/editor", { back: true }));
      assert.deepEqual(p.assigned, ["https://app.louez.io/online-store/editor"]);
    });

    it("leaves a deeper page of another tab to the router: it is pushed on this tab", () => {
      const p = page({ tab: "customers" });
      for (const href of [
        "/dashboard/reservations/r1?x=1",
        "/dashboard/reservations/r1/edit",
        "/dashboard/reservations/new?customerId=c1",
      ]) {
        const event = click(href);
        p.fire("click", event);
        assert.equal(event.defaultPrevented, false, href);
      }
      assert.deepEqual(p.assigned, []);
    });

    it("leaves links within the tab, other sites and new windows to the page", () => {
      const p = page({ tab: "reservations" });
      for (const event of [
        click("/dashboard/reservations/r1"),
        click("/dashboard/products"),
        click("https://louez.io/aide"),
        click("/dashboard/customers", { target: "_blank" }),
        click("/api/export/customers", { download: true }),
      ]) {
        p.fire("click", event);
        assert.equal(event.defaultPrevented, false);
      }
      assert.deepEqual(p.assigned, []);
    });

    it("sends a link to a page that is no part of the app through a full navigation", () => {
      const p = page({ tab: "home" });
      for (const href of ["/velo-brest", "/velo-brest/catalog/", "/partner/p1"]) {
        const event = click(href);
        p.fire("click", event);
        assert.equal(event.defaultPrevented, true, href);
      }
      assert.equal(p.assigned.length, 3);
      const signedOut = page({ screen: "signed-out", tab: null, path: "/login" });
      signedOut.fire("click", click("/velo-brest"));
      signedOut.fire("click", click("/api/auth/callback/google"));
      assert.deepEqual(signedOut.assigned, ["https://app.louez.io/velo-brest"]);
    });

    it("hands over full-screen, signed-out and download paths from a tab", () => {
      const p = page({ tab: "menu" });
      for (const href of ["/online-store/editor", "/login", "/api/reservations/r1/contract"]) {
        p.fire("click", click(href));
      }
      assert.equal(p.assigned.length, 3);
    });

    it("hands dashboard links over from the full-screen page, never from the signed-out one", () => {
      const full = page({ screen: "full-screen", tab: null });
      full.fire("click", click("/dashboard/settings"));
      assert.equal(full.assigned.length, 1);
      const signedOut = page({ screen: "signed-out", tab: null });
      signedOut.fire("click", click("/dashboard"));
      assert.equal(signedOut.assigned.length, 0);
    });

    it("hands over exactly the links the app would not load in place", () => {
      const paths = [
        "/dashboard",
        "/dashboard/",
        "/dashboard/reservations",
        "/dashboard/reservations/r1",
        "/dashboard/customers/c1",
        "/dashboard/menu",
        "/dashboard/menus",
        "/dashboard/products/p1",
        "/dashboardx",
        "/onboarding/branding",
        "/multi-store",
        "/login",
        "/signup",
        "/terms",
        "/account/delete",
        "/api/auth/callback/google",
        "/api/export/customers",
        "/files/a.png",
        "/velo-brest",
        "/",
      ];
      const screens: { screen: "tab" | "signed-out" | "full-screen"; tab: NativeTabId | null }[] = [
        ...NATIVE_TAB_ORDER.map((tab) => ({ screen: "tab" as const, tab })),
        { screen: "full-screen", tab: null },
        { screen: "signed-out", tab: null },
      ];
      for (const { screen, tab } of screens) {
        const p = page({ screen, tab });
        for (const path of paths) {
          const event = click(path);
          p.fire("click", event);
          const decision = decideNavigation(`${origin}${path}`, {
            origin,
            screen,
            tab,
            isTopFrame: true,
          });
          assert.equal(
            event.defaultPrevented,
            decision.action !== "load",
            `${screen} ${tab} ${path}`,
          );
        }
      }
    });
  });
});

describe("tabOwnership", () => {
  it("gives the contract's owner of every path", () => {
    const owner = (path: string) =>
      tabOwnership().find((rule) =>
        rule.exact ? path === rule.root : path === rule.root || path.startsWith(`${rule.root}/`),
      )?.tab ?? null;
    for (const path of [
      "/dashboard",
      "/dashboard/products",
      "/dashboard/reservations",
      "/dashboard/reservations/r1/edit",
      "/dashboard/reservationsx",
      "/dashboard/customers/c1",
      "/dashboard/menu",
      "/dashboard/menu/settings",
      "/onboarding",
    ]) {
      assert.equal(owner(path), ownerTabForPath(path), path);
    }
  });
});
