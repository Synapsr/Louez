import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type NavigationContext,
  type NavigationDecision,
  decideNavigation,
  decideNewWindow,
  decideReachedPage,
  guardDecision,
  isOnTabRoot,
  leaveReachedPage,
  tabAfterFullScreen,
  pageOfUrl,
  readDashboardTarget,
  readLinkTarget,
  readReturnPath,
  resolvePushTarget,
} from "./navigation";

const origin = "https://app.louez.io";
const home: NavigationContext = { origin, screen: "tab", tab: "home", isTopFrame: true };
const reservations: NavigationContext = { ...home, tab: "reservations" };
const customers: NavigationContext = { ...home, tab: "customers" };
const menu: NavigationContext = { ...home, tab: "menu" };
const signedOut: NavigationContext = { origin, screen: "signed-out", tab: null, isTopFrame: true };
const fullScreen: NavigationContext = {
  origin,
  screen: "full-screen",
  tab: null,
  isTopFrame: true,
};
const frame: NavigationContext = { ...home, isTopFrame: false };

describe("decideNavigation: dashboard pages in the tabs", () => {
  it("keeps a page of the current tab in place", () => {
    assert.deepEqual(decideNavigation(`${origin}/dashboard/reservations/r1`, reservations), {
      action: "load",
    });
    assert.deepEqual(
      decideNavigation(`${origin}/dashboard/reservations?status=pending`, reservations),
      {
        action: "load",
      },
    );
  });

  it("opens another tab's root page in that tab", () => {
    assert.deepEqual(
      decideNavigation(`${origin}/dashboard/reservations?view=calendar`, customers),
      {
        action: "switch-tab",
        tab: "reservations",
        path: "/dashboard/reservations?view=calendar",
      },
    );
    assert.deepEqual(decideNavigation(`${origin}/dashboard/`, reservations), {
      action: "switch-tab",
      tab: "home",
      path: "/dashboard",
    });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/customers/`, menu), {
      action: "switch-tab",
      tab: "customers",
      path: "/dashboard/customers",
    });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/menu`, home), {
      action: "switch-tab",
      tab: "menu",
      path: "/dashboard/menu",
    });
  });

  it("pushes a deeper page of another tab on the current tab, as a native app does", () => {
    // A customer's reservation, opened from the customer: Back returns to the customer.
    for (const path of [
      "/dashboard/reservations/r1",
      "/dashboard/reservations/r1?store=s1",
      "/dashboard/reservations/r1/edit",
      "/dashboard/reservations/new?customerId=c1",
    ]) {
      assert.deepEqual(decideNavigation(`${origin}${path}`, customers), { action: "load" }, path);
    }
    assert.deepEqual(decideNavigation(`${origin}/dashboard/customers/c1`, reservations), {
      action: "load",
    });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/customers/c1`, menu), {
      action: "load",
    });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/reservations/r1`, home), {
      action: "load",
    });
  });

  it("pushes pages without an owner tab on the current tab", () => {
    assert.deepEqual(decideNavigation(`${origin}/dashboard/products/p1`, reservations), {
      action: "load",
    });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/settings`, menu), { action: "load" });
  });

  it("reads the origin without regard to case", () => {
    assert.deepEqual(decideNavigation("HTTPS://APP.LOUEZ.IO/dashboard/products", home), {
      action: "load",
    });
  });

  it("loads the origin's other pages (auth callbacks, API redirects)", () => {
    assert.deepEqual(decideNavigation(`${origin}/api/auth/callback/google?code=x`, home), {
      action: "load",
    });
    assert.deepEqual(decideNavigation(`${origin}/`, home), { action: "load" });
    assert.deepEqual(decideNavigation(`${origin}/files/store/logo.png`, home), { action: "load" });
    for (const path of ["/terms", "/privacy", "/handoffs/h1", "/account/delete", "/register"]) {
      assert.deepEqual(decideNavigation(`${origin}${path}`, home), { action: "load" }, path);
      assert.deepEqual(decideNavigation(`${origin}${path}`, signedOut), { action: "load" }, path);
    }
  });

  it("opens the host's pages that are no part of the app in the in-app browser", () => {
    for (const path of [
      "/velo-brest",
      "/velo-brest/catalog?x=1",
      "/partner/p1",
      "/admin",
      "/demo",
      "/dashboards",
      "/account",
    ]) {
      for (const context of [home, signedOut, fullScreen]) {
        assert.deepEqual(
          decideNavigation(`${origin}${path}`, context),
          { action: "in-app-browser", url: `${origin}${path}` },
          `${context.screen} ${path}`,
        );
      }
    }
  });
});

describe("decideNavigation: session and screens", () => {
  it("leaves the tabs when a signed-out page shows", () => {
    assert.deepEqual(decideNavigation(`${origin}/login?callbackUrl=%2Fdashboard`, home), {
      action: "signed-out",
      path: "/login?callbackUrl=%2Fdashboard",
    });
    assert.deepEqual(decideNavigation(`${origin}/change-password`, menu), {
      action: "signed-out",
      path: "/change-password",
    });
  });

  it("shows the end of a deleted account signed out", () => {
    assert.deepEqual(decideNavigation(`${origin}/account-deleted`, home), {
      action: "signed-out",
      path: "/account-deleted",
    });
    assert.deepEqual(decideNavigation(`${origin}/account-deleted`, fullScreen), {
      action: "signed-out",
      path: "/account-deleted",
    });
    assert.deepEqual(decideNavigation(`${origin}/account-deleted`, signedOut), { action: "load" });
    // The confirmation itself is a signed-in page, in the tab it opened in.
    assert.deepEqual(decideNavigation(`${origin}/account/delete/confirm`, home), {
      action: "load",
    });
  });

  it("keeps signed-out pages and the dashboard in the signed-out WebView", () => {
    assert.deepEqual(decideNavigation(`${origin}/signup`, signedOut), { action: "load" });
    assert.deepEqual(decideNavigation(`${origin}/dashboard`, signedOut), { action: "load" });
    assert.deepEqual(decideNavigation(`${origin}/onboarding`, signedOut), { action: "load" });
  });

  it("opens full-screen pages over the tabs", () => {
    assert.deepEqual(decideNavigation(`${origin}/online-store/appearance`, menu), {
      action: "full-screen",
      path: "/online-store/appearance",
    });
    assert.deepEqual(decideNavigation(`${origin}/onboarding`, home), {
      action: "full-screen",
      path: "/onboarding",
    });
    assert.deepEqual(decideNavigation(`${origin}/invitation/abc`, home), {
      action: "full-screen",
      path: "/invitation/abc",
    });
  });

  it("closes a full-screen page when it reaches the dashboard", () => {
    assert.deepEqual(decideNavigation(`${origin}/online-store/x`, fullScreen), { action: "load" });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/reservations`, fullScreen), {
      action: "open-in-tab",
      tab: "reservations",
      path: "/dashboard/reservations",
    });
    assert.deepEqual(decideNavigation(`${origin}/dashboard/settings`, fullScreen), {
      action: "open-in-tab",
      tab: null,
      path: "/dashboard/settings",
    });
    assert.deepEqual(decideNavigation(`${origin}/login`, fullScreen), {
      action: "signed-out",
      path: "/login",
    });
  });
});

describe("decideNavigation: files, purchases and other sites", () => {
  it("never loads a download path", () => {
    for (const path of [
      "/api/reservations/r1/contract",
      "/api/reservations/r1/invoices/i1",
      "/api/inspections/x/report",
      "/api/export/customers.csv",
      "/api/calendar/ics",
    ]) {
      assert.deepEqual(decideNavigation(`${origin}${path}?store=s1`, home), {
        action: "download",
        url: `${origin}${path}?store=s1`,
      });
    }
  });

  it("refuses purchase pages", () => {
    assert.deepEqual(decideNavigation("https://checkout.stripe.com/c/pay/cs_1", home), {
      action: "purchase",
    });
    assert.deepEqual(decideNavigation("https://billing.stripe.com/p/session/1", fullScreen), {
      action: "purchase",
    });
  });

  it("refuses purchase pages written the way a browser still reads them", () => {
    for (const url of [
      "https://checkout.stripe.com:/c/pay/cs_1",
      "https://checkout.stripe.com./c/pay/cs_1",
      "https://checkout.stripe.com.:443/c/pay/cs_1",
      "https://CHECKOUT.STRIPE.COM/c/pay/cs_1",
    ]) {
      assert.deepEqual(decideNavigation(url, home), { action: "purchase" }, url);
      assert.deepEqual(decideNavigation(url, frame), { action: "block" }, url);
    }
  });

  it("blocks addresses a browser reads differently from their text", () => {
    for (const url of [
      "https://a@b@checkout.stripe.com/c/pay",
      "https://user@checkout.stripe.com/c/pay",
      "https://evil.example\\@app.louez.io/dashboard",
      "https://checkout.stripe\t.com/c/pay",
      "https://checkout%2Estripe.com/c/pay",
      "https:checkout.stripe.com/c/pay",
      "https:///checkout.stripe.com/c/pay",
      "https://app.louez.io:99999/dashboard",
    ]) {
      assert.deepEqual(decideNavigation(url, home), { action: "block" }, url);
      assert.deepEqual(decideNavigation(url, frame), { action: "block" }, url);
    }
  });

  it("never treats a lookalike of the dashboard as the dashboard", () => {
    const dotted = `https://app.louez.io./dashboard/reservations`;
    assert.deepEqual(decideNavigation(dotted, home), { action: "in-app-browser", url: dotted });
    assert.deepEqual(decideNavigation(`${origin}:443/dashboard/reservations`, home), {
      action: "switch-tab",
      tab: "reservations",
      path: "/dashboard/reservations",
    });
  });

  it("opens other https sites in the in-app browser", () => {
    const url = "https://connect.stripe.com/express/x";
    assert.deepEqual(decideNavigation(url, home), { action: "in-app-browser", url });
    const lookalike = "https://app.louez.io.example.com/dashboard";
    assert.deepEqual(decideNavigation(lookalike, home), {
      action: "in-app-browser",
      url: lookalike,
    });
  });

  it("blocks plain http elsewhere and unknown schemes", () => {
    for (const url of [
      "http://example.com",
      "javascript:alert(1)",
      "intent://scan#Intent;scheme=zxing;end",
      "file:///etc/hosts",
      "data:text/html,<p>x</p>",
      "louez://native-return?to=/dashboard",
      "not a url",
    ]) {
      assert.deepEqual(decideNavigation(url, home), { action: "block" }, url);
    }
  });

  it("hands mail, phone, messages and calendars to the system", () => {
    for (const url of [
      "mailto:hello@example.com",
      "tel:+33123456789",
      "sms:+33123456789",
      "whatsapp://send?text=hi",
      "webcal://app.louez.io/api/calendar/ics",
      "https://wa.me/33123456789",
    ]) {
      assert.deepEqual(decideNavigation(url, home), { action: "system", url }, url);
    }
  });
});

describe("decideNavigation: frames", () => {
  it("lets frames load web content", () => {
    for (const url of [
      "https://js.stripe.com/v3/elements.html",
      "about:srcdoc",
      "blob:https://app.louez.io/1",
    ]) {
      assert.deepEqual(decideNavigation(url, frame), { action: "load" }, url);
    }
  });

  it("never lets a frame open a purchase page or leave the web", () => {
    assert.deepEqual(decideNavigation("https://checkout.stripe.com/c/pay", frame), {
      action: "block",
    });
    assert.deepEqual(decideNavigation("javascript:alert(1)", frame), { action: "block" });
    assert.deepEqual(decideNavigation("tel:+33123", frame), { action: "block" });
  });
});

describe("decideNewWindow", () => {
  it("ignores blank popups", () => {
    assert.deepEqual(decideNewWindow("about:blank", home), { action: "block" });
    assert.deepEqual(decideNewWindow("", home), { action: "block" });
  });

  it("opens another https site in the in-app browser", () => {
    assert.deepEqual(decideNewWindow("https://example.com/help", home), {
      action: "in-app-browser",
      url: "https://example.com/help",
    });
    assert.deepEqual(decideNewWindow(`${origin}/velo-brest`, home), {
      action: "in-app-browser",
      url: `${origin}/velo-brest`,
    });
  });

  it("hands mail, phone, messages and WhatsApp to the system (the share buttons)", () => {
    for (const url of [
      "mailto:a@example.com",
      "sms:+33123",
      "tel:+33123",
      "https://wa.me/?text=x",
    ]) {
      assert.deepEqual(decideNewWindow(url, home), { action: "system", url }, url);
    }
    assert.deepEqual(decideNewWindow("https://checkout.stripe.com/c/pay", home), {
      action: "purchase",
    });
  });

  it("opens a page of the app this WebView shows in place", () => {
    assert.deepEqual(decideNewWindow(`${origin}/dashboard/products/p1`, home), { action: "load" });
    assert.deepEqual(decideNewWindow(`${origin}/dashboard/reservations/r1`, home), {
      action: "load",
    });
    assert.deepEqual(decideNewWindow(`${origin}/terms`, signedOut), { action: "load" });
  });

  it("never signs out, downloads, switches tabs or changes the screen", () => {
    for (const [url, context] of [
      [`${origin}/login`, home],
      [`${origin}/change-password`, fullScreen],
      [`${origin}/api/reservations/r1/contract`, home],
      [`${origin}/api/export/customers`, signedOut],
      [`${origin}/dashboard/reservations`, home],
      [`${origin}/dashboard/settings`, fullScreen],
      [`${origin}/online-store/editor`, home],
      [`${origin}/api/native/return?to=/dashboard`, home],
      [`${origin}/api/auth/sign-out`, home],
    ] as const) {
      assert.deepEqual(decideNewWindow(url, context), { action: "block" }, url);
    }
  });

  it("refuses plain http and anything that is not a web page", () => {
    for (const url of [
      "http://example.com",
      "javascript:alert(1)",
      "data:text/html,x",
      "intent://x#Intent;end",
    ]) {
      assert.deepEqual(decideNewWindow(url, home), { action: "block" }, url);
    }
  });
});

describe("guardDecision", () => {
  const decisions: NavigationDecision[] = [
    { action: "load" },
    { action: "block" },
    { action: "signed-out", path: "/login" },
    { action: "switch-tab", tab: "customers", path: "/dashboard/customers" },
    { action: "open-in-tab", tab: null, path: "/dashboard" },
    { action: "full-screen", path: "/onboarding" },
    { action: "download", url: `${origin}/api/reservations/r1/contract` },
    { action: "purchase" },
    { action: "in-app-browser", url: "https://docs.louez.io" },
    { action: "system", url: "tel:+33600000000" },
  ];
  const block = { action: "block" };

  it("lets the WebView on screen act, a browser or a system app only after a touch", () => {
    for (const decision of decisions) {
      assert.deepEqual(guardDecision(decision, { visible: true, recentTouch: true }), decision);
    }
    for (const decision of decisions) {
      const external = decision.action === "in-app-browser" || decision.action === "system";
      assert.deepEqual(
        guardDecision(decision, { visible: true, recentTouch: false }),
        external ? block : decision,
        decision.action,
      );
    }
  });

  it("lets a WebView behind the screen only load its pages or end the session", () => {
    for (const decision of decisions) {
      const kept = ["load", "block", "signed-out"].includes(decision.action);
      for (const recentTouch of [true, false]) {
        assert.deepEqual(
          guardDecision(decision, { visible: false, recentTouch }),
          kept ? decision : block,
          decision.action,
        );
      }
    }
  });
});

describe("readDashboardTarget", () => {
  it("accepts dashboard paths and same-origin dashboard URLs", () => {
    assert.equal(
      readDashboardTarget("/dashboard/reservations/r1?store=s1", origin),
      "/dashboard/reservations/r1?store=s1",
    );
    assert.equal(
      readDashboardTarget(`${origin}/dashboard/settings#team`, origin),
      "/dashboard/settings#team",
    );
    assert.equal(readDashboardTarget("/dashboard/", origin), "/dashboard");
  });

  it("refuses anything else", () => {
    for (const value of [
      null,
      42,
      "",
      "dashboard",
      "//evil.example/dashboard",
      "https://evil.example/dashboard",
      "http://app.louez.io/dashboard",
      "/dashboard/../login",
      "/dashboard/%2e%2e/login",
      "/dashboard%2fx",
      "/dashboard\\x",
      "/dashboard x",
      "/login",
      "/api/export",
      "/dashboardx",
      "javascript:alert(1)",
      `/dashboard/${"x".repeat(2100)}`,
    ]) {
      assert.equal(readDashboardTarget(value, origin), null, String(value));
    }
  });
});

describe("resolvePushTarget", () => {
  it("opens the notification's page in its owner tab", () => {
    assert.deepEqual(
      resolvePushTarget({ url: "/dashboard/reservations/r1?store=s1", storeId: "s1" }, origin),
      {
        tab: "reservations",
        path: "/dashboard/reservations/r1?store=s1",
      },
    );
    assert.deepEqual(resolvePushTarget({ url: "/dashboard?store=s1" }, origin), {
      tab: "home",
      path: "/dashboard?store=s1",
    });
  });

  it("uses the current tab for pages without an owner", () => {
    assert.deepEqual(resolvePushTarget({ url: "/dashboard/products/p1" }, origin), {
      tab: null,
      path: "/dashboard/products/p1",
    });
  });

  it("ignores notifications without a valid dashboard page", () => {
    for (const data of [
      null,
      undefined,
      "x",
      {},
      { url: 1 },
      { url: "https://evil.example" },
      { url: "/login" },
    ]) {
      assert.equal(resolvePushTarget(data, origin), null);
    }
  });
});

describe("readLinkTarget", () => {
  it("opens the dashboard and the account deletion confirmation, with their fragment", () => {
    assert.equal(
      readLinkTarget(`${origin}/dashboard/reservations/r1?store=s1`, origin),
      "/dashboard/reservations/r1?store=s1",
    );
    assert.equal(
      readLinkTarget(`${origin}/account/delete/confirm#token=abc&reason=x`, origin),
      "/account/delete/confirm#token=abc&reason=x",
    );
  });

  it("refuses any other page or site", () => {
    for (const url of [
      `${origin}/dashboardx`,
      `${origin}/account/delete`,
      `${origin}/account/delete/confirmx`,
      `${origin}/account-deleted`,
      `${origin}/login`,
      `${origin}/api/export/customers`,
      "https://evil.example/dashboard",
    ]) {
      assert.equal(readLinkTarget(url, origin), null, url);
    }
  });
});

describe("readReturnPath", () => {
  it("reads the page a browser session hands back", () => {
    assert.equal(
      readReturnPath(
        "louez://native-return?to=%2Fdashboard%2Fsettings%2Fpayments%3Fstripe%3Ddone",
        origin,
      ),
      "/dashboard/settings/payments?stripe=done",
    );
    assert.equal(readReturnPath("louez://native-return/?to=/dashboard", origin), "/dashboard");
  });

  it("takes every page the web may return to, and only those", () => {
    assert.equal(
      readReturnPath("louez://native-return?to=%2Fonboarding%2Fstripe%3Fdone%3D1", origin),
      "/onboarding/stripe?done=1",
    );
    for (const to of ["/onboardingx", "/multi-store", "/account/delete", "/api/export"]) {
      assert.equal(
        readReturnPath(`louez://native-return?to=${encodeURIComponent(to)}`, origin),
        null,
        to,
      );
    }
  });

  it("refuses other addresses and pages", () => {
    for (const url of [
      undefined,
      "louez://native-return",
      "louez://native-returned?to=/dashboard",
      "louez://other?to=/dashboard",
      "https://app.louez.io/api/native/return?to=/dashboard",
      "louez://native-return?to=https://evil.example",
      "louez://native-return?to=/login",
    ]) {
      assert.equal(readReturnPath(url, origin), null, String(url));
    }
  });
});

describe("isOnTabRoot", () => {
  it("is true on the tab's own root only", () => {
    assert.equal(isOnTabRoot("/dashboard/reservations?status=pending", "reservations"), true);
    assert.equal(isOnTabRoot("/dashboard/reservations/r1", "reservations"), false);
    assert.equal(isOnTabRoot("/dashboard", "home"), true);
    assert.equal(isOnTabRoot("/dashboard/products", "home"), false);
    assert.equal(isOnTabRoot(null, "menu"), true);
  });
});

describe("decideReachedPage", () => {
  const tab = { origin, screen: "tab", tab: "reservations" } as const;
  const shown = { origin, screen: "full-screen", tab: null } as const;
  const out = { origin, screen: "signed-out", tab: null } as const;

  it("leaves a page where it belongs alone", () => {
    assert.equal(decideReachedPage(`${origin}/dashboard/reservations/r1`, tab), null);
    assert.equal(decideReachedPage(`${origin}/dashboard/products`, tab), null);
    // A deeper page of another tab the router pushed: it stays on this tab.
    assert.equal(decideReachedPage(`${origin}/dashboard/customers/c1`, tab), null);
    assert.equal(decideReachedPage(`${origin}/onboarding/store`, shown), null);
    assert.equal(decideReachedPage(`${origin}/signup`, out), null);
    assert.equal(decideReachedPage(`${origin}/onboarding`, out), null);
  });

  it("gives a page the router reached the decision a load of it would have had", () => {
    // The multi-store page, the command palette, a header action…
    assert.deepEqual(decideReachedPage(`${origin}/dashboard`, tab), {
      action: "switch-tab",
      tab: "home",
      path: "/dashboard",
    });
    assert.deepEqual(decideReachedPage(`${origin}/onboarding?step=2`, tab), {
      action: "full-screen",
      path: "/onboarding?step=2",
    });
    assert.deepEqual(decideReachedPage(`${origin}/dashboard/customers/c1`, shown), {
      action: "open-in-tab",
      tab: "customers",
      path: "/dashboard/customers/c1",
    });
    assert.deepEqual(decideReachedPage(`${origin}/demo-store`, tab), {
      action: "in-app-browser",
      url: `${origin}/demo-store`,
    });
  });

  it("reads the sign-in page as the end of the session, a dashboard page signed out as signed in", () => {
    assert.deepEqual(decideReachedPage(`${origin}/login?callbackUrl=%2Fdashboard`, tab), {
      action: "signed-out",
      path: "/login?callbackUrl=%2Fdashboard",
    });
    assert.equal(decideReachedPage(`${origin}/signup`, shown)?.action, "signed-out");
    assert.equal(decideReachedPage(`${origin}/account-deleted`, tab)?.action, "signed-out");
    assert.deepEqual(decideReachedPage(`${origin}/dashboard/`, out), {
      action: "signed-in",
      path: "/dashboard",
    });
  });

  it("ignores other sites and files", () => {
    assert.equal(decideReachedPage("https://evil.example/login", tab), null);
    assert.equal(decideReachedPage("https://evil.example/dashboard", out), null);
    assert.equal(decideReachedPage(`${origin}/api/reservations/r1/contract`, tab), null);
  });
});

describe("leaveReachedPage", () => {
  it("goes back from another screen's page, to the root when there is nothing before", () => {
    assert.equal(
      leaveReachedPage({ action: "switch-tab", tab: "home", path: "/dashboard" }),
      "back-or-root",
    );
    assert.equal(leaveReachedPage({ action: "in-app-browser", url: origin }), "back-or-root");
    assert.equal(leaveReachedPage({ action: "block" }), "back-or-root");
    // The tab's root would send to the full-screen page again.
    assert.equal(leaveReachedPage({ action: "full-screen", path: "/onboarding" }), "back");
  });

  it("stays when the screen itself goes", () => {
    assert.equal(leaveReachedPage({ action: "signed-out", path: "/login" }), "stay");
    assert.equal(
      leaveReachedPage({ action: "open-in-tab", tab: null, path: "/dashboard" }),
      "stay",
    );
    assert.equal(leaveReachedPage({ action: "load" }), "stay");
  });
});

describe("tabAfterFullScreen", () => {
  it("reloads a tab that shows a page of its own", () => {
    const shown = { loaded: true, page: "/dashboard/reservations/r1?tab=items" };
    assert.equal(tabAfterFullScreen("reservations", shown, origin), "reload");
  });

  it("starts a tab over at its root when reloading would send back", () => {
    // Its first load opened the page (a ?store= link, a store not set up yet).
    assert.equal(
      tabAfterFullScreen("home", { loaded: false, page: "/dashboard?store=s2" }, origin),
      "root",
    );
    assert.equal(tabAfterFullScreen("home", { loaded: true, page: null }, origin), "root");
    // Its router reached a page that is not its own.
    assert.equal(tabAfterFullScreen("home", { loaded: true, page: "/onboarding" }, origin), "root");
    assert.equal(
      tabAfterFullScreen("menu", { loaded: true, page: "/dashboard/customers" }, origin),
      "root",
    );
  });

  it("reloads a tab on a deeper page of another tab, pushed there", () => {
    assert.equal(
      tabAfterFullScreen("customers", { loaded: true, page: "/dashboard/reservations/r1" }, origin),
      "reload",
    );
  });
});

describe("pageOfUrl", () => {
  it("keeps the dashboard's own pages only", () => {
    assert.equal(
      pageOfUrl("https://app.louez.io/dashboard/x/?a=1#b", "https://app.louez.io"),
      "/dashboard/x?a=1#b",
    );
    assert.equal(pageOfUrl("https://louez.io/dashboard", "https://app.louez.io"), null);
  });
});
