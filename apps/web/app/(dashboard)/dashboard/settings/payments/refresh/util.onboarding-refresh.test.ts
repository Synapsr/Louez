import assert from "node:assert/strict";
import { test } from "node:test";

import { resolveStripeOnboardingRefresh } from "./util.onboarding-refresh";

// The refresh of a store's expired onboarding link: a new link for its account, never for
// an account other stores share that the member does not all manage.

const run = async (access: "full" | "shared", linkFails = false) => {
  const calls: string[] = [];
  const refresh = await resolveStripeOnboardingRefresh("acct_1Shared", {
    readAccess: async (accountId) => {
      calls.push(`access:${accountId}`);
      return access;
    },
    createLink: async (accountId) => {
      calls.push(`link:${accountId}`);
      if (linkFails) throw new Error("Stripe timed out");
      return `https://connect.stripe.test/setup/${accountId}`;
    },
  });
  return { refresh, calls };
};

test("a member who may act on the whole account: a new link for it", async () => {
  assert.deepEqual(await run("full"), {
    refresh: { kind: "link", url: "https://connect.stripe.test/setup/acct_1Shared" },
    calls: ["access:acct_1Shared", "link:acct_1Shared"],
  });
});

test("an account another store shares, which the member does not manage: no link asked", async () => {
  assert.deepEqual(await run("shared"), {
    refresh: { kind: "none" },
    calls: ["access:acct_1Shared"],
  });
});

test("Stripe makes no link: said", async () => {
  assert.deepEqual((await run("full", true)).refresh, { kind: "failed" });
});
