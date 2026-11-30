import assert from "node:assert/strict";
import { test } from "node:test";

import {
  STRIPE_MIGRATION_MODE,
  sanitizeStripeNextPath,
  stripeMigrationReturnUrls,
  stripeReturnUrls,
} from "./stripe-return";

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

test("the onboarding of the store's own account comes back to the settings pages in migration mode", () => {
  assert.equal(STRIPE_MIGRATION_MODE, "migrate");
  const { returnUrl, refreshUrl } = stripeMigrationReturnUrls();
  assert.match(returnUrl, /\/dashboard\/settings\/payments\/callback\?mode=migrate$/);
  assert.match(refreshUrl, /\/dashboard\/settings\/payments\/refresh\?mode=migrate$/);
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
