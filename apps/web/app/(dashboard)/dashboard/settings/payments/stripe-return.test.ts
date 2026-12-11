import assert from "node:assert/strict";
import { test } from "node:test";

import { activeStoreSwitchPath, dashboardReturnPath } from "@/lib/util.active-store-link";

import {
  STRIPE_MIGRATION_MODE,
  readStripeMigrationAccount,
  sanitizeStripeNextPath,
  stripeMigrationPaths,
  stripeMigrationReturnUrls,
  stripeReturnUrls,
} from "./stripe-return";

const STORE_A = "store_a_00000000000001";

// `next` round-trips through Stripe's hosted KYC: only the onboarding steps that can
// follow the payment step are allowed, anything else would be an open redirect.

test("the KYC detour comes back to the source step", () => {
  assert.equal(sanitizeStripeNextPath("/onboarding/source"), "/onboarding/source");
});

test("any other value goes to the settings callback", () => {
  for (const value of [
    undefined,
    null,
    "",
    "/dashboard",
    "/onboarding/source?x=1",
    "https://evil.test/onboarding/source",
    "//evil.test",
    ["/onboarding/source"],
  ]) {
    assert.equal(sanitizeStripeNextPath(value), null, JSON.stringify(value));
  }
});

test("the onboarding of a store's own account comes back naming the store and the account", () => {
  assert.equal(STRIPE_MIGRATION_MODE, "migrate");
  const attempt = { storeId: STORE_A, accountId: "acct_1NewStoreA" };
  const { returnPath, refreshPath } = stripeMigrationPaths(attempt);
  assert.equal(
    returnPath,
    `/dashboard/settings/payments/callback?mode=migrate&account=acct_1NewStoreA&store=${STORE_A}`,
  );
  assert.equal(
    refreshPath,
    `/dashboard/settings/payments/refresh?mode=migrate&account=acct_1NewStoreA&store=${STORE_A}`,
  );
  const { returnUrl, refreshUrl } = stripeMigrationReturnUrls(attempt);
  assert.ok(returnUrl.endsWith(returnPath), returnUrl);
  assert.ok(refreshUrl.endsWith(refreshPath), refreshUrl);
});

test("a return opened while another store is open goes through that store's switch first", () => {
  const base = "http://dashboard.invalid";
  for (const path of Object.values(
    stripeMigrationPaths({ storeId: STORE_A, accountId: "acct_1NewStoreA" }),
  )) {
    // The proxy hands a dashboard URL naming a store to the active-store route, which
    // opens it (asking first when another one is open) and comes back without it.
    const switchPath = activeStoreSwitchPath(new URL(path, base));
    assert.ok(switchPath, path);
    const params = new URL(switchPath, base).searchParams;
    assert.equal(params.get("store"), STORE_A);
    const next = new URL(dashboardReturnPath(params.get("next")), base);
    assert.equal(next.searchParams.has("store"), false);
    assert.equal(
      readStripeMigrationAccount(Object.fromEntries(next.searchParams)),
      "acct_1NewStoreA",
    );
  }
});

test("a return names its account only in migration mode, as an id Stripe makes", () => {
  assert.equal(readStripeMigrationAccount({ mode: "migrate", account: "acct_1Ab" }), "acct_1Ab");
  for (const params of [
    {},
    { mode: "migrate" },
    { account: "acct_1Ab" },
    { mode: "other", account: "acct_1Ab" },
    { mode: "migrate", account: "" },
    { mode: "migrate", account: "acct_" },
    { mode: "migrate", account: "cus_1Ab" },
    { mode: "migrate", account: "acct_1Ab/../x" },
    { mode: "migrate", account: ["acct_1Ab"] },
  ]) {
    assert.equal(readStripeMigrationAccount(params), null, JSON.stringify(params));
  }
});

test("the store's first onboarding keeps its own return, without migration mode", () => {
  const { returnUrl, refreshUrl } = stripeReturnUrls(null);
  assert.match(returnUrl, /\/dashboard\/settings\/payments\/callback$/);
  assert.match(refreshUrl, /\/dashboard\/settings\/payments\/refresh$/);
  assert.match(
    stripeReturnUrls("/onboarding/source").returnUrl,
    /\/callback\?next=%2Fonboarding%2Fsource$/,
  );
});
