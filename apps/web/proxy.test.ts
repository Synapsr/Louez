import assert from "node:assert/strict";
import { afterEach, before, describe, test } from "node:test";

import { NextRequest } from "next/server";

// The proxy's share of the self-host gating (louez-billing docs/plans/design.md §7.2):
// with LOUEZ_BILLING off, billing pages answer 404 before any layout sends the visitor
// to the login, and no referral cookie is captured.

process.env.SKIP_ENV_VALIDATION = "true";
process.env.LOUEZ_MODE = "platform";
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
process.env.NEXT_PUBLIC_APP_DOMAIN = "localhost:3000";

const REFERRAL_CODE = "LOUEZABCDEFG";

describe("proxy billing gate", () => {
  let proxy: typeof import("./proxy").proxy;

  before(async () => {
    ({ proxy } = await import("./proxy"));
  });

  afterEach(() => {
    delete process.env.LOUEZ_BILLING;
    delete process.env.BILLING_SERVICE_URL;
  });

  const visit = (path: string, host = "localhost:3000") =>
    proxy(new NextRequest(new URL(path, `http://${host}`), { headers: { host } }));

  test("billing pages answer 404 when billing is off, for anyone", async () => {
    for (const path of [
      "/dashboard/settings/subscription",
      "/dashboard/subscription?plans=1",
      "/dashboard/billing",
      "/dashboard/settings/billing",
      "/dashboard/settings/billing/statements",
      "/dashboard/settings/referrals",
      "/dashboard/ai-credits",
      "/dashboard/settings/admin",
      "/admin",
      "/admin/finance",
    ]) {
      const response = await visit(path);
      assert.equal(response.status, 404, path);
    }
  });

  test("neither billing URL reaches the storefront of a standalone instance", async () => {
    process.env.LOUEZ_MODE = "standalone";
    try {
      for (const path of ["/dashboard/billing", "/dashboard/settings/billing"]) {
        assert.equal((await visit(path)).status, 404, path);
      }
    } finally {
      process.env.LOUEZ_MODE = "platform";
    }
  });

  test("other pages, and billing pages with billing on, pass through", async () => {
    for (const path of [
      "/dashboard",
      "/dashboard/settings/payments",
      "/dashboard/sms",
      "/administration",
      "/onboarding",
      "/onboarding/stripe",
    ]) {
      assert.notEqual((await visit(path)).status, 404, path);
    }
    process.env.LOUEZ_BILLING = "cloud";
    for (const path of ["/dashboard/settings/subscription", "/admin/finance"]) {
      assert.notEqual((await visit(path)).status, 404, path);
    }
  });

  test("Louez Cloud's terms answer 404 when billing is off, a store's terms never", async () => {
    // The dashboard host and the root host serve app/(legal)/terms.
    assert.equal((await visit("/terms")).status, 404, "dashboard host");
    assert.equal((await visit("/terms", "www.localhost:3000")).status, 404, "root host");
    assert.notEqual((await visit("/privacy")).status, 404, "the privacy policy stays reachable");
    // A storefront's /terms is the store's own terms and conditions.
    const storefront = await visit("/terms", "shop.localhost:3000");
    assert.notEqual(storefront.status, 404);
    assert.match(storefront.headers.get("x-middleware-rewrite") ?? "", /\/shop\/terms$/);

    process.env.LOUEZ_BILLING = "cloud";
    assert.notEqual((await visit("/terms")).status, 404);
    assert.notEqual((await visit("/terms", "www.localhost:3000")).status, 404);
  });

  test("on a standalone instance only a fresh install's /terms is Louez's", async () => {
    const realFetch = globalThis.fetch;
    process.env.LOUEZ_MODE = "standalone";
    try {
      // No onboarded store yet: /terms would reach Louez Cloud's terms page.
      globalThis.fetch = async () => new Response(null, { status: 404 });
      assert.equal((await visit("/terms")).status, 404);
      // With its store, /terms is the store's terms and conditions.
      globalThis.fetch = async () => Response.json({ slug: "solo" });
      const withStore = await visit("/terms");
      assert.notEqual(withStore.status, 404);
      assert.match(withStore.headers.get("x-middleware-rewrite") ?? "", /\/solo\/terms$/);
    } finally {
      globalThis.fetch = realFetch;
      process.env.LOUEZ_MODE = "platform";
    }
  });

  test("a referral code is captured only when billing is on", async () => {
    const off = await visit(`/login?ref=${REFERRAL_CODE}`);
    assert.equal(off.cookies.get("louez_referral"), undefined);

    process.env.LOUEZ_BILLING = "cloud";
    const on = await visit(`/login?ref=${REFERRAL_CODE}`);
    assert.equal(on.cookies.get("louez_referral")?.value, REFERRAL_CODE);
  });

  test("the sign-up page captures a referral code too", async () => {
    process.env.LOUEZ_BILLING = "cloud";
    const response = await visit(`/signup?ref=${REFERRAL_CODE}`);
    assert.equal(response.cookies.get("louez_referral")?.value, REFERRAL_CODE);
  });

  test("on a standalone instance, /signup and Louez's account pages are the app's, not the store's", async () => {
    const realFetch = globalThis.fetch;
    process.env.LOUEZ_MODE = "standalone";
    try {
      globalThis.fetch = async () => Response.json({ slug: "solo" });
      for (const path of ["/signup", "/login"]) {
        const response = await visit(path);
        assert.equal(response.headers.get("x-middleware-rewrite"), null, path);
      }
      // A store's renters have their account under /account: Louez's own pages stay Louez's.
      for (const path of ["/account/delete", "/account/delete/confirm", "/account-deleted"]) {
        const response = await visit(path);
        assert.equal(response.headers.get("x-middleware-rewrite"), null, path);
      }
      const renterAccount = await visit("/account/reservations");
      assert.equal(
        new URL(renterAccount.headers.get("x-middleware-rewrite") ?? "").pathname,
        "/solo/account/reservations",
      );
    } finally {
      globalThis.fetch = realFetch;
      process.env.LOUEZ_MODE = "platform";
    }
  });

  test("a link from the site keeps its page and button, and nothing else does", async () => {
    const fromSite = await visit(
      "/signup?ref_page=%2Ffr%2Ftarifs&ref_cta=home_hero&utm_source=google&utm_medium=cpc&other=1",
    );
    assert.equal(
      fromSite.cookies.get("louez_site_ref")?.value,
      "ref_page=%2Ffr%2Ftarifs&ref_cta=home_hero&utm_source=google&utm_medium=cpc",
    );
    // The utm alone do not say the visitor came from the site; a button name is a name.
    assert.equal(
      (await visit("/signup?utm_source=google")).cookies.get("louez_site_ref"),
      undefined,
    );
    assert.equal(
      (await visit("/signup?ref_cta=jane%40example.com")).cookies.get("louez_site_ref"),
      undefined,
    );
  });
  test("a dashboard link naming its store goes to the active-store route, other requests do not", async () => {
    const rewrite = async (path: string, host?: string) =>
      (await visit(path, host)).headers.get("x-middleware-rewrite");
    const target = new URL(
      (await rewrite("/dashboard/products/p1?tab=units&store=s1&_rsc=x")) ?? "",
    );
    assert.equal(target.pathname, "/api/active-store");
    assert.equal(target.searchParams.get("store"), "s1");
    assert.equal(target.searchParams.get("next"), "/dashboard/products/p1?tab=units");

    assert.equal(await rewrite("/dashboard/products/p1"), null);
    const action = await proxy(
      new NextRequest(new URL("/dashboard/products/p1?store=s1", "http://localhost:3000"), {
        method: "POST",
        headers: { host: "localhost:3000" },
      }),
    );
    assert.equal(
      action.headers.get("x-middleware-rewrite"),
      null,
      "a Server Action reaches its page",
    );
    assert.equal(await rewrite("/login?store=s1"), null);
    // On a store's subdomain, /dashboard is a storefront path.
    assert.match(
      (await rewrite("/dashboard?store=s1", "shop.localhost:3000")) ?? "",
      /\/shop\/dashboard/,
    );

    process.env.LOUEZ_MODE = "standalone";
    try {
      const standalone = new URL((await rewrite("/dashboard?store=s1")) ?? "");
      assert.equal(standalone.pathname, "/api/active-store");
    } finally {
      process.env.LOUEZ_MODE = "platform";
    }
  });

  test("a handoff page loads no analytics and sends no Referer, on any host", async () => {
    const token = `${"a".repeat(21)}${"s".repeat(43)}`;
    for (const [path, host] of [
      [`/handoffs/${token}`, "localhost:3000"],
      [`/handoffs/return/${"a".repeat(21)}/${"t".repeat(43)}`, "localhost:3000"],
      [`/handoffs/${token}`, "shop.localhost:3000"],
    ] as const) {
      const response = await visit(path, host);
      assert.equal(response.headers.get("x-middleware-request-x-louez-handoff"), "1", path);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer", path);
      assert.equal(response.headers.get("cache-control"), "no-store", path);
      assert.equal(response.headers.get("x-middleware-rewrite"), null, "never a storefront");
    }
    const dashboard = await visit("/dashboard");
    assert.equal(dashboard.headers.get("x-middleware-request-x-louez-handoff"), null);
    // The marker comes from the proxy only.
    const forged = await proxy(
      new NextRequest(new URL("/dashboard", "http://localhost:3000"), {
        headers: { host: "localhost:3000", "x-louez-handoff": "1" },
      }),
    );
    assert.equal(forged.status, 400);
  });

  test("a signing link's page gets no session of the device, on any host, in the language it asks", async () => {
    const token = `${"a".repeat(21)}${"s".repeat(43)}`;
    for (const [path, host, method] of [
      [`/sign/${token}?lang=ja`, "localhost:3000", "GET"],
      [`/sign/${token}/document?lang=ja`, "localhost:3000", "GET"],
      [`/sign/${token}/submit?lang=ja`, "localhost:3000", "POST"],
      [`/sign/${token}?lang=ja`, "shop.localhost:3000", "GET"],
    ] as const) {
      // A tablet signed in to the dashboard: its cookie and credential stay out.
      const response = await proxy(
        new NextRequest(new URL(path, `http://${host}`), {
          method,
          headers: {
            host,
            cookie: "better-auth.session_token=member; louez_active_store=s1",
            authorization: "Bearer member-key",
          },
        }),
      );
      // Never refused nor sent to the dashboard for the session it had.
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get("location"), null, path);
      assert.equal(response.headers.get("x-middleware-next"), "1", path);
      const overridden = response.headers.get("x-middleware-override-headers")?.split(",") ?? [];
      assert.ok(!overridden.includes("cookie"), path);
      assert.ok(!overridden.includes("authorization"), path);
      assert.equal(response.headers.get("x-middleware-request-cookie"), null, path);
      assert.equal(response.headers.get("x-middleware-request-x-louez-signing-locale"), "ja", path);
      assert.equal(
        response.headers.get("x-middleware-request-x-louez-handoff"),
        "1",
        "no analytics",
      );
      assert.equal(response.headers.get("referrer-policy"), "no-referrer", path);
      assert.equal(response.headers.get("cache-control"), "no-store", path);
      assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/, path);
      assert.equal(response.headers.get("x-middleware-rewrite"), null, "never a storefront");
      assert.doesNotMatch(
        /frame-src ([^;]*)/.exec(response.headers.get("content-security-policy") ?? "")?.[1] ?? "",
        /blob:/,
        "the PDF is never a blob frame",
      );
    }
    const unknownLanguage = await visit(`/sign/${token}?lang=xx`);
    assert.equal(unknownLanguage.headers.get("x-middleware-request-x-louez-signing-locale"), null);
    // The language marker comes from the proxy only.
    const forged = await proxy(
      new NextRequest(new URL(`/sign/${token}`, "http://localhost:3000"), {
        headers: { host: "localhost:3000", "x-louez-signing-locale": "ja" },
      }),
    );
    assert.equal(forged.status, 400);
  });

  test("only the handoff page itself may send its form to the provider", async () => {
    const token = `${"a".repeat(21)}${"s".repeat(43)}`;
    const formAction = async (path: string, host?: string) =>
      /form-action ([^;]*)/.exec(
        (await visit(path, host)).headers.get("content-security-policy") ?? "",
      )?.[1];
    for (const path of [
      `/handoffs/${token}`,
      `/handoffs/${token}?retry=1`,
      `/handoffs/${token}?changed=1`,
      // Next serves the page under this spelling too, without a redirect.
      `/handoffs/${token}/`,
      `/handoffs/${token}/?retry=1`,
    ]) {
      assert.equal(await formAction(path), "'self' https:", path);
      assert.equal(await formAction(path, "shop.localhost:3000"), "'self' https:", path);
    }
    for (const path of [
      `/handoffs/${token}/continue`,
      `/handoffs/${token}/decide`,
      `/handoffs/${token}/sign-in`,
      `/handoffs/done/${"a".repeat(21)}/`,
      `/handoffs/done/${"a".repeat(21)}`,
      `/handoffs/return/${"a".repeat(21)}/${"t".repeat(43)}`,
      "/dashboard",
      "/dashboard/settings/payments",
    ]) {
      assert.equal(await formAction(path), "'self'", path);
    }
  });

  test("OpenAI's domain check reaches its route untouched, on every host and mode", async () => {
    const path = "/.well-known/openai-apps-challenge";
    const check = async (host: string) => {
      const response = await visit(path, host);
      assert.equal(response.status, 200, host);
      assert.equal(response.headers.get("x-middleware-next"), "1", host);
      assert.equal(response.headers.get("x-middleware-rewrite"), null, `${host}: no rewrite`);
      assert.equal(response.headers.get("location"), null, `${host}: no redirect`);
    };
    // The dashboard host (app.louez.io serves the MCP server), the root host and a storefront.
    for (const host of ["localhost:3000", "www.localhost:3000", "shop.localhost:3000"]) {
      await check(host);
    }
    process.env.LOUEZ_MODE = "standalone";
    try {
      await check("localhost:3000");
    } finally {
      process.env.LOUEZ_MODE = "platform";
    }
  });
});

describe("proxy partner link", () => {
  let proxy: typeof import("./proxy").proxy;
  let partnerCookie: typeof import("./lib/partners/partner-cookie");
  const SECRET = "a-server-secret-for-the-proxy-test";

  before(async () => {
    ({ proxy } = await import("./proxy"));
    partnerCookie = await import("./lib/partners/partner-cookie");
  });

  afterEach(() => {
    delete process.env.AUTH_SECRET;
  });

  const follow = (path: string) =>
    proxy(
      new NextRequest(new URL(path, "http://shop.localhost:3000"), {
        headers: { host: "shop.localhost:3000" },
      }),
    );

  test("a partner's link sets a cookie signed with the server's secret, which the checkout reads", async () => {
    process.env.AUTH_SECRET = SECRET;
    const response = await follow("/?partner=Camping-Les-Pins");
    const value = response.cookies.get(partnerCookie.PARTNER_COOKIE)?.value;
    assert.ok(value);
    const link = partnerCookie.readPartnerCookie(value, "shop", SECRET);
    assert.equal(link?.code, "camping-les-pins");
    assert.equal(partnerCookie.readPartnerCookie(value, "shop", "another-secret"), null);
  });

  test("without a secret to sign it, no partner cookie is set", async () => {
    const response = await follow("/?partner=camping-les-pins");
    assert.equal(response.cookies.get(partnerCookie.PARTNER_COOKIE), undefined);
  });
});
