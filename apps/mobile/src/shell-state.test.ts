import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type PageInfo,
  type ShellState,
  badgeSignal,
  closeFullScreen,
  dashboardLoaded,
  documentStarted,
  enterSignedOut,
  enterTabs,
  flagSignal,
  fullScreenClosable,
  fullScreenGone,
  hasSessionToForget,
  initialShellState,
  openDestination,
  openFullScreen,
  openInTab,
  pageSignal,
  reloadTabs,
  selectTab,
  setAsideTab,
  visibleScreen,
  warmTab,
} from "./shell-state";

function page(overrides: Partial<PageInfo> = {}): PageInfo {
  return {
    path: "/dashboard",
    title: "Louez",
    signedIn: true,
    userId: "u1",
    storeId: "s1",
    storeUrl: "https://demo.louez.io",
    theme: "light",
    locale: "fr",
    background: "#ffffff",
    ...overrides,
  };
}

function signedOut(): ShellState {
  return enterSignedOut(initialShellState(), "/login");
}

describe("initial state", () => {
  it("starts on the Home tab, mounted alone, before the session is known", () => {
    const state = initialShellState();
    assert.equal(state.mode, "tabs");
    assert.equal(state.session, "starting");
    assert.equal(state.destination, null);
    assert.equal(state.activeTab, "home");
    assert.deepEqual(state.mountedTabs, ["home"]);
    assert.equal(visibleScreen(state), "home");
  });
});

describe("tabs", () => {
  it("mounts a tab the first time it is shown, in tab bar order", () => {
    let state = selectTab(initialShellState(), "menu");
    state = selectTab(state, "reservations");
    assert.deepEqual(state.mountedTabs, ["home", "reservations", "menu"]);
    assert.equal(state.activeTab, "reservations");
  });

  it("warms a tab without showing it", () => {
    const state = warmTab(initialShellState(), "customers");
    assert.equal(state.activeTab, "home");
    assert.deepEqual(state.mountedTabs, ["home", "customers"]);
    assert.equal(warmTab(state, "customers"), state);
  });

  it("opens a page in its owner tab, or in the tab on screen", () => {
    let state = openInTab(initialShellState(), "reservations", "/dashboard/reservations/r1");
    assert.equal(state.activeTab, "reservations");
    assert.deepEqual(state.requests.reservations, { path: "/dashboard/reservations/r1", seq: 1 });
    state = openInTab(state, null, "/dashboard/products");
    assert.equal(state.activeTab, "reservations");
    assert.deepEqual(state.requests.reservations, { path: "/dashboard/products", seq: 2 });
  });

  it("asks again for the same page", () => {
    const once = openInTab(initialShellState(), "home", "/dashboard");
    const twice = openInTab(once, "home", "/dashboard");
    assert.notEqual(once.requests.home?.seq, twice.requests.home?.seq);
  });

  it("reloads a tab with a new WebView and forgets what its page said", () => {
    let state = pageSignal(initialShellState(), "home", page());
    state = flagSignal(state, "overlayOpen", "home", true);
    state = reloadTabs(state, ["home"]);
    assert.equal(state.generations.home, 1);
    assert.equal(state.pages.home, undefined);
    assert.equal(state.overlayOpen.home, undefined);
  });

  it("sets aside a tab behind the screen, which starts over once shown", () => {
    let state = warmTab(initialShellState(), "customers");
    state = flagSignal(state, "atTop", "customers", false);
    state = setAsideTab(state, "customers");
    assert.deepEqual(state.mountedTabs, ["home"]);
    assert.equal(state.atTop.customers, undefined);
    state = selectTab(state, "customers");
    assert.deepEqual(state.mountedTabs, ["home", "customers"]);
    assert.equal(state.requests.customers, undefined);
  });

  it("never sets aside the tab on screen, nor a tab not mounted", () => {
    const state = openFullScreen(warmTab(initialShellState(), "customers"), "/onboarding", "home");
    assert.equal(setAsideTab(state, "home"), state);
    assert.equal(setAsideTab(state, "menu"), state);
    assert.equal(setAsideTab(signedOut(), "home").mode, "signed-out");
  });
});

describe("session", () => {
  it("closes the tabs when a signed-out page shows up", () => {
    let state = selectTab(initialShellState(), "customers");
    state = pageSignal(state, "customers", page());
    state = openFullScreen(state, "/online-store", null);
    state = enterSignedOut(state, "/login?callbackUrl=%2Fdashboard");
    assert.equal(state.mode, "signed-out");
    assert.equal(state.signedOut.path, "/login?callbackUrl=%2Fdashboard");
    assert.deepEqual(state.mountedTabs, []);
    assert.equal(state.fullScreen, null);
    assert.equal(state.identity, null);
    assert.equal(visibleScreen(state), "signed-out");
    assert.ok(state.generations.home > 0 && state.generations.customers > 0);
  });

  it("is decided by the first tab that finds out", () => {
    const state = signedOut();
    assert.equal(enterSignedOut(state, "/login"), state);
  });

  it("closes the tabs when a page reports it is signed out", () => {
    const state = pageSignal(
      initialShellState(),
      "home",
      page({ signedIn: false, path: "/dashboard" }),
    );
    assert.equal(state.mode, "signed-out");
    assert.equal(state.signedOut.path, "/login");
    const onSignup = pageSignal(
      initialShellState(),
      "home",
      page({ signedIn: false, path: "/signup" }),
    );
    assert.equal(onSignup.signedOut.path, "/signup");
    // A deleted account ends on its own page, shown signed out.
    const deleted = pageSignal(
      initialShellState(),
      "home",
      page({ signedIn: false, path: "/account-deleted", userId: null, storeId: null }),
    );
    assert.equal(deleted.mode, "signed-out");
    assert.equal(deleted.signedOut.path, "/account-deleted");
  });

  it("never closes the tabs because a tab behind said so on a dashboard page", () => {
    let state = selectTab(initialShellState(), "reservations");
    state = pageSignal(state, "reservations", page({ path: "/dashboard/reservations/r1" }));
    state = warmTab(state, "customers");
    // The Customers warmup could not read the session (a brief database error).
    const next = pageSignal(
      state,
      "customers",
      page({ path: "/dashboard/customers", signedIn: false, userId: null, storeId: null }),
    );
    assert.equal(next.mode, "tabs");
    assert.deepEqual(next.identity, { userId: "u1", storeId: "s1" });
    assert.equal(next.latestPage?.storeUrl, "https://demo.louez.io");
    assert.deepEqual(next.generations, state.generations);
  });

  it("closes the tabs when a tab behind reaches a signed-out page", () => {
    const state = pageSignal(
      warmTab(initialShellState(), "customers"),
      "customers",
      page({ path: "/login", signedIn: false }),
    );
    assert.equal(state.mode, "signed-out");
    assert.equal(state.signedOut.path, "/login");
  });

  it("closes the tabs when a tab behind agrees with the screen on top", () => {
    let state = warmTab(initialShellState(), "customers");
    state = pageSignal(state, "customers", page({ path: "/dashboard/customers", signedIn: false }));
    assert.equal(state.mode, "tabs");
    // The user opens Customers: it is on top, and Home now says the same.
    state = selectTab(state, "customers");
    state = pageSignal(state, "home", page({ signedIn: false }));
    assert.equal(state.mode, "signed-out");
  });

  it("closes the tabs when the full-screen page on top says so, not the tab under it", () => {
    let state = openFullScreen(initialShellState(), "/online-store", null);
    assert.equal(pageSignal(state, "home", page({ signedIn: false })).mode, "tabs");
    state = pageSignal(state, "full-screen", page({ path: "/online-store", signedIn: false }));
    assert.equal(state.mode, "signed-out");
  });

  it("brings the tabs back once the signed-out WebView reaches the dashboard", () => {
    const state = pageSignal(
      signedOut(),
      "signed-out",
      page({ path: "/dashboard/reservations?status=pending" }),
    );
    assert.equal(state.mode, "tabs");
    assert.equal(state.activeTab, "reservations");
    assert.deepEqual(state.mountedTabs, ["reservations"]);
    assert.equal(state.requests.reservations?.path, "/dashboard/reservations?status=pending");
    assert.deepEqual(state.identity, { userId: "u1", storeId: "s1" });
  });

  it("opens a tab's root without a request", () => {
    const state = enterTabs(signedOut(), "/dashboard");
    assert.equal(state.activeTab, "home");
    assert.deepEqual(state.requests, {});
  });

  it("opens a page without an owner tab in Home", () => {
    const state = enterTabs(signedOut(), "/dashboard/products");
    assert.equal(state.activeTab, "home");
    assert.equal(state.requests.home?.path, "/dashboard/products");
  });

  it("keeps the first setup and the password change in the signed-out WebView", () => {
    const base = signedOut();
    assert.equal(pageSignal(base, "signed-out", page({ path: "/onboarding" })).mode, "signed-out");
    assert.equal(
      pageSignal(base, "signed-out", page({ path: "/change-password" })).mode,
      "signed-out",
    );
    assert.equal(enterTabs(base, "/onboarding/profile").mode, "signed-out");
  });

  it("ignores what tabs say while signed out, and the signed-out page while signed in", () => {
    const out = signedOut();
    assert.equal(pageSignal(out, "home", page()), out);
    const tabs = initialShellState();
    assert.equal(pageSignal(tabs, "signed-out", page()), tabs);
  });

  it("reloads the other tabs when the user or the store changes", () => {
    let state = initialShellState();
    for (const tab of ["reservations", "customers"] as const) state = warmTab(state, tab);
    state = pageSignal(state, "home", page());
    assert.deepEqual(state.generations, { home: 0, reservations: 0, customers: 0, menu: 0 });
    state = pageSignal(state, "customers", page({ path: "/dashboard/customers" }));
    assert.deepEqual(state.generations, { home: 0, reservations: 0, customers: 0, menu: 0 });
    state = pageSignal(state, "customers", page({ path: "/dashboard/customers", storeId: "s2" }));
    assert.deepEqual(state.generations, { home: 1, reservations: 1, customers: 0, menu: 0 });
    assert.deepEqual(state.identity, { userId: "u1", storeId: "s2" });
    assert.ok(state.pages.customers);
    assert.equal(state.pages.home, undefined);
  });

  it("keeps the last page for the theme and the language, not its account", () => {
    const state = pageSignal(initialShellState(), "home", page({ theme: "dark", locale: "de" }));
    assert.equal(state.latestPage?.theme, "dark");
    assert.deepEqual(enterSignedOut(state, "/login").latestPage, {
      path: "",
      title: "",
      signedIn: false,
      userId: null,
      storeId: null,
      storeUrl: null,
      theme: "dark",
      locale: "de",
      background: "#ffffff",
    });
    assert.equal(enterSignedOut(initialShellState(), "/login").latestPage, null);
  });
});

describe("signals", () => {
  it("stores chrome, overlay and scroll per screen, unchanged when equal", () => {
    let state = flagSignal(initialShellState(), "tabBarHidden", "home", true);
    assert.equal(state.tabBarHidden.home, true);
    assert.equal(flagSignal(state, "tabBarHidden", "home", true), state);
    state = flagSignal(state, "atTop", "reservations", false);
    assert.equal(state.atTop.reservations, false);
  });

  it("forgets a page's overlay and chrome when a new document starts", () => {
    let state = flagSignal(initialShellState(), "overlayOpen", "home", true);
    state = documentStarted(state, "home");
    assert.equal(state.overlayOpen.home, undefined);
    assert.equal(documentStarted(state, "home"), state);
  });

  it("keeps the badge count", () => {
    const state = badgeSignal(initialShellState(), 3);
    assert.equal(state.pendingReservations, 3);
    assert.equal(badgeSignal(state, 3), state);
  });
});

describe("full-screen page", () => {
  it("opens over the tab it came from and closes back to it", () => {
    let state = selectTab(initialShellState(), "menu");
    state = openFullScreen(state, "/online-store", null);
    assert.deepEqual(state.fullScreen, {
      path: "/online-store",
      opener: "menu",
      seq: 1,
      screen: 1,
      locked: false,
    });
    assert.equal(visibleScreen(state), "full-screen");
    state = flagSignal(state, "overlayOpen", "full-screen", true);
    state = closeFullScreen(state);
    assert.equal(state.fullScreen, null);
    assert.equal(state.overlayOpen["full-screen"], undefined);
    assert.equal(visibleScreen(state), "menu");
  });

  it("does not open while signed out", () => {
    const state = signedOut();
    assert.equal(openFullScreen(state, "/onboarding", null), state);
  });

  it("shows another page in place of the one shown, on the same screen", () => {
    let state = openFullScreen(initialShellState(), "/online-store", "home");
    state = openFullScreen(state, "/multi-store", "home");
    assert.equal(state.fullScreen?.path, "/multi-store");
    assert.equal(state.fullScreen?.screen, 1);
    assert.equal(state.fullScreen?.seq, 2);
  });

  it("forgets a page only when its own screen goes", () => {
    let state = openFullScreen(initialShellState(), "/online-store", "home");
    const first = state.fullScreen?.screen ?? -1;
    state = closeFullScreen(state);
    state = openFullScreen(state, "/onboarding", "home");
    // The first screen leaves after the second one showed.
    assert.equal(fullScreenGone(state, first), state);
    state = fullScreenGone(state, state.fullScreen?.screen ?? -1);
    assert.equal(state.fullScreen, null);
  });

  it("offers no way back from the first setup before a dashboard page showed", () => {
    let state = openFullScreen(initialShellState(), "/onboarding", "home");
    assert.equal(fullScreenClosable(state), false);
    state = pageSignal(state, "full-screen", page({ path: "/onboarding/store", storeId: null }));
    assert.equal(fullScreenClosable(state), false);
    assert.equal(
      fullScreenClosable(openFullScreen(initialShellState(), "/invitation/i1", null)),
      true,
    );
    // Once a tab showed the dashboard, there is somewhere to go back to.
    state = dashboardLoaded(initialShellState(), "home", "/dashboard");
    assert.equal(state.dashboardShown, true);
    assert.equal(fullScreenClosable(openFullScreen(state, "/onboarding", "home")), true);
    assert.equal(dashboardLoaded(state, "full-screen", "/dashboard").dashboardShown, true);
    assert.equal(
      dashboardLoaded(initialShellState(), "full-screen", "/dashboard").dashboardShown,
      false,
    );
  });

  it("locks the setup a tab was sent to without a touch", () => {
    // The tab finished loading /dashboard before the page sent it on to the setup.
    const state = dashboardLoaded(initialShellState(), "home", "/dashboard");
    const sent = openFullScreen(state, "/onboarding", "home", false);
    assert.equal(sent.fullScreen?.locked, true);
    assert.equal(fullScreenClosable(sent), false);
    // The user's own way there (a new store), and other pages, can still be closed.
    assert.equal(fullScreenClosable(openFullScreen(state, "/onboarding", "home", true)), true);
    assert.equal(openFullScreen(state, "/online-store", "home", false).fullScreen?.locked, false);
  });

  it("locks the page the closed one went back to sends straight back to", () => {
    let state = dashboardLoaded(initialShellState(), "home", "/dashboard");
    state = openFullScreen(state, "/onboarding", "home");
    state = closeFullScreen(state, { tab: "home", path: "/onboarding" });
    assert.deepEqual(state.reopenGuard, { tab: "home", root: "/onboarding" });
    // The server sends the tab there again: closing would loop.
    const again = openFullScreen(state, "/onboarding?step=1", "home");
    assert.equal(again.fullScreen?.locked, true);
    assert.equal(fullScreenClosable(again), false);
    assert.equal(again.reopenGuard, null);
    // Another page, or one opened from another tab, is the user's own.
    assert.equal(openFullScreen(state, "/online-store", "home").fullScreen?.locked, false);
    assert.equal(openFullScreen(state, "/onboarding", "menu").fullScreen?.locked, false);
    // The tab showed its own page: the guard is done.
    const back = dashboardLoaded(state, "home", "/dashboard");
    assert.equal(back.reopenGuard, null);
    assert.equal(openFullScreen(back, "/onboarding", "home").fullScreen?.locked, false);
    assert.deepEqual(dashboardLoaded(state, "menu", "/dashboard/settings").reopenGuard, {
      tab: "home",
      root: "/onboarding",
    });
  });

  it("forgets the dashboard and the guard once signed out", () => {
    let state = dashboardLoaded(initialShellState(), "home", "/dashboard");
    state = closeFullScreen(openFullScreen(state, "/onboarding", "home"), {
      tab: "home",
      path: "/onboarding",
    });
    state = enterSignedOut(state, "/login");
    assert.equal(state.dashboardShown, false);
    assert.equal(state.reopenGuard, null);
  });
});

describe("destination of a notification or a link", () => {
  const RESERVATION = "/dashboard/reservations/r1";

  it("opens at once, and is shown once its tab says signed in", () => {
    let state = openDestination(initialShellState(), "reservations", RESERVATION);
    assert.equal(state.activeTab, "reservations");
    assert.equal(state.requests.reservations?.path, RESERVATION);
    assert.deepEqual(state.destination, {
      tab: "reservations",
      path: RESERVATION,
      openedIn: "reservations",
    });
    // Home, mounted at launch, says signed in first: the session is known.
    state = pageSignal(state, "home", page());
    assert.equal(state.session, "signed-in");
    assert.ok(state.destination);
    state = pageSignal(state, "reservations", page({ path: RESERVATION }));
    assert.equal(state.destination, null);
  });

  it("opens in its owner tab, whichever tab is on screen", () => {
    const onCustomers = selectTab(initialShellState(), "customers");
    const state = openDestination(onCustomers, "reservations", RESERVATION);
    assert.equal(state.activeTab, "reservations");
    assert.equal(state.requests.reservations?.path, RESERVATION);
    assert.equal(state.requests.customers, undefined);
  });

  it("survives the sign-in page at a cold start and opens once signed in", () => {
    let state = openDestination(initialShellState(), "reservations", RESERVATION);
    // Home redirected to the sign-in page before the reservation loaded.
    state = enterSignedOut(state, "/login?callbackUrl=%2Fdashboard");
    assert.equal(state.mode, "signed-out");
    assert.deepEqual(state.requests, {});
    assert.equal(state.destination?.path, RESERVATION);
    state = pageSignal(state, "signed-out", page({ path: "/dashboard" }));
    assert.equal(state.mode, "tabs");
    assert.equal(state.session, "signed-in");
    assert.equal(state.activeTab, "reservations");
    assert.deepEqual(state.mountedTabs, ["reservations"]);
    assert.equal(state.requests.reservations?.path, RESERVATION);
    assert.equal(state.destination, null);
  });

  it("waits for the sign-in when it arrives signed out, then opens", () => {
    let state = openDestination(signedOut(), "reservations", RESERVATION);
    assert.equal(state.mode, "signed-out");
    assert.deepEqual(state.destination, { tab: "reservations", path: RESERVATION, openedIn: null });
    state = enterTabs(state, "/dashboard");
    assert.equal(state.activeTab, "reservations");
    assert.equal(state.requests.reservations?.path, RESERVATION);
  });

  it("opens a page without an owner tab in Home after the sign-in", () => {
    let state = openDestination(signedOut(), null, "/dashboard/products/p1");
    state = enterTabs(state, "/dashboard/reservations");
    assert.equal(state.activeTab, "home");
    assert.equal(state.requests.home?.path, "/dashboard/products/p1");
  });

  it("opens the account deletion confirmation in the sign-in WebView, signed out", () => {
    const CONFIRM = "/account/delete/confirm#token=abc";
    const before = signedOut();
    const state = openDestination(before, null, CONFIRM);
    assert.equal(state.mode, "signed-out");
    assert.equal(state.destination, null);
    assert.deepEqual(state.signedOut, {
      path: CONFIRM,
      generation: before.signedOut.generation + 1,
    });
  });

  it("opens the account deletion confirmation there when the tabs give way at launch", () => {
    const CONFIRM = "/account/delete/confirm#token=abc";
    let state = openDestination(initialShellState(), null, CONFIRM);
    assert.equal(state.requests.home?.path, CONFIRM);
    // The page, signed out, went to the sign-in page from Home.
    state = enterSignedOut(state, "/login?callbackUrl=%2Faccount%2Fdelete%2Fconfirm");
    assert.equal(state.signedOut.path, CONFIRM);
    assert.equal(state.destination, null);
  });

  it("is shown when its dashboard page loaded without signals (an older web)", () => {
    let state = openDestination(initialShellState(), "reservations", RESERVATION);
    assert.equal(dashboardLoaded(state, "reservations", "/login"), state);
    assert.equal(dashboardLoaded(state, "signed-out", RESERVATION), state);
    state = dashboardLoaded(state, "home", "/dashboard");
    assert.equal(state.session, "signed-in");
    assert.ok(state.destination);
    state = dashboardLoaded(state, "reservations", RESERVATION);
    assert.equal(state.destination, null);
    assert.equal(dashboardLoaded(state, "reservations", RESERVATION), state);
  });

  it("starts over after a sign-out: the next tabs are not known signed in", () => {
    const state = enterSignedOut(pageSignal(initialShellState(), "home", page()), "/login");
    assert.equal(state.session, "starting");
  });
});

describe("what a sign-out forgets", () => {
  it("keeps the pages' storage when the session was never known (a launch signed out)", () => {
    assert.equal(hasSessionToForget(initialShellState()), false);
  });

  it("forgets it once a page confirmed the session", () => {
    assert.equal(hasSessionToForget(pageSignal(initialShellState(), "home", page())), true);
  });

  it("has nothing more to forget once signed out", () => {
    assert.equal(hasSessionToForget(signedOut()), false);
  });
});
