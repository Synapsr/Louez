import assert from "node:assert/strict";
import { describe, it } from "node:test";

import vm from "node:vm";

import { type AndroidBackState, androidBackAction } from "./android-back";
import { navigateScript } from "./bridge/injected";
import { NATIVE_TAB_ROOTS, type NativeTabId } from "./bridge/protocol";
import { decideNavigation, isOnTabRoot } from "./navigation";

const base: AndroidBackState = {
  screen: "tab",
  tab: "reservations",
  sheetOpen: false,
  overlayOpen: false,
  canGoBack: false,
  onTabRoot: true,
  closable: true,
};

describe("androidBackAction", () => {
  it("lets the navigator close a native sheet first", () => {
    assert.equal(
      androidBackAction({ ...base, sheetOpen: true, overlayOpen: true, canGoBack: true }),
      "pass",
    );
  });

  it("closes the page's overlay before going back", () => {
    assert.equal(
      androidBackAction({ ...base, overlayOpen: true, canGoBack: true }),
      "close-overlay",
    );
    assert.equal(
      androidBackAction({ ...base, screen: "signed-out", tab: null, overlayOpen: true }),
      "close-overlay",
    );
  });

  it("goes back in the page when it can", () => {
    assert.equal(androidBackAction({ ...base, canGoBack: true, onTabRoot: false }), "page-back");
    assert.equal(
      androidBackAction({ ...base, screen: "full-screen", tab: null, canGoBack: true }),
      "page-back",
    );
  });

  it("returns to the tab root, then to Home, then leaves", () => {
    assert.equal(androidBackAction({ ...base, onTabRoot: false }), "tab-root");
    assert.equal(androidBackAction(base), "home-tab");
    assert.equal(androidBackAction({ ...base, tab: "home" }), "pass");
  });

  it("closes a full-screen page without history", () => {
    assert.equal(androidBackAction({ ...base, screen: "full-screen", tab: null }), "close-screen");
  });

  it("leaves the app from a full-screen page with no way back to the tabs", () => {
    const locked = { ...base, screen: "full-screen", tab: null, closable: false } as const;
    assert.equal(androidBackAction(locked), "leave-app");
    assert.equal(androidBackAction({ ...locked, canGoBack: true }), "page-back");
    assert.equal(androidBackAction({ ...locked, overlayOpen: true }), "close-overlay");
  });

  it("leaves the app from the first signed-out page", () => {
    assert.equal(
      androidBackAction({ ...base, screen: "signed-out", tab: null, onTabRoot: false }),
      "pass",
    );
  });
});

const origin = "https://app.louez.io";

/** One tab's WebView history, moved by the scripts the shell injects. */
class TabHistory {
  entries: string[];
  index: number;

  constructor(...urls: string[]) {
    this.entries = urls;
    this.index = urls.length - 1;
  }

  get path(): string {
    return new URL(this.entries[this.index] ?? origin).pathname;
  }

  run(script: string): void {
    const location = {
      assign: (url: string) => {
        this.entries = [...this.entries.slice(0, this.index + 1), url];
        this.index += 1;
      },
      replace: (url: string) => {
        this.entries[this.index] = url;
      },
    };
    vm.runInNewContext(script, { location });
  }
}

/** Presses Back until the app lets the system have it, at most 10 times. */
function pressBack(tabs: Partial<Record<NativeTabId, TabHistory>>, start: NativeTabId): string[] {
  let tab = start;
  const actions: string[] = [];
  for (let press = 0; press < 10; press++) {
    const history = tabs[tab];
    if (!history) throw new Error(`no history for ${tab}`);
    const action = androidBackAction({
      ...base,
      tab,
      canGoBack: history.index > 0,
      onTabRoot: isOnTabRoot(history.path, tab),
    });
    actions.push(action);
    if (action === "pass") break;
    if (action === "page-back") history.index -= 1;
    if (action === "tab-root") history.run(navigateScript(`${origin}${NATIVE_TAB_ROOTS[tab]}`));
    if (action === "home-tab") tab = "home";
  }
  return actions;
}

describe("several Back presses", () => {
  it("leave a tab opened on an inner page: its root, then Home, then the system", () => {
    const tabs = {
      reservations: new TabHistory(`${origin}/dashboard/reservations/r1`),
      home: new TabHistory(`${origin}/dashboard`),
    };
    assert.deepEqual(pressBack(tabs, "reservations"), ["tab-root", "home-tab", "pass"]);
    // The root replaced the inner page: no way back to it, no loop.
    assert.deepEqual(tabs.reservations.entries, [`${origin}/dashboard/reservations`]);
  });

  it("go back through the tab's history first", () => {
    const tabs = {
      customers: new TabHistory(
        `${origin}/dashboard/customers`,
        `${origin}/dashboard/customers/c1`,
        `${origin}/dashboard/customers/c1/edit`,
      ),
      home: new TabHistory(`${origin}/dashboard`),
    };
    assert.deepEqual(pressBack(tabs, "customers"), ["page-back", "page-back", "home-tab", "pass"]);
  });

  it("go back from another tab's page opened in this one to the page it was opened from", () => {
    const tabs = {
      customers: new TabHistory(
        `${origin}/dashboard/customers`,
        `${origin}/dashboard/customers/c1`,
      ),
      home: new TabHistory(`${origin}/dashboard`),
    };
    // A tap on one of the customer's reservations: pushed on the Customers tab.
    const url = `${origin}/dashboard/reservations/r1`;
    const decision = decideNavigation(url, {
      origin,
      screen: "tab",
      tab: "customers",
      isTopFrame: true,
    });
    assert.deepEqual(decision, { action: "load" });
    tabs.customers.run(`location.assign(${JSON.stringify(url)})`);
    assert.deepEqual(pressBack(tabs, "customers"), ["page-back", "page-back", "home-tab", "pass"]);
    assert.equal(tabs.customers.index, 0);
  });

  it("leave another tab's page with no history before it for this tab's root", () => {
    const tabs = {
      customers: new TabHistory(`${origin}/dashboard/reservations/r1`),
      home: new TabHistory(`${origin}/dashboard`),
    };
    assert.deepEqual(pressBack(tabs, "customers"), ["tab-root", "home-tab", "pass"]);
    assert.deepEqual(tabs.customers.entries, [`${origin}/dashboard/customers`]);
  });

  it("from Home on an inner page with no history: its root, then the system", () => {
    const tabs = { home: new TabHistory(`${origin}/dashboard/products/p1`) };
    assert.deepEqual(pressBack(tabs, "home"), ["tab-root", "pass"]);
  });
});
