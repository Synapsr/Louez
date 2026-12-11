import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConnectedAccountFinances } from "@/lib/stripe/connected-account-finances";

import { readStoreStripeAccountView } from "./store-account-view";

// The payment settings' view of the store's active Stripe account: its balance, payouts
// and dashboard only for a member who may see the account whole, and no dashboard button
// for an account Stripe gives none. Stripe and the database are replaced.

const FINANCES: ConnectedAccountFinances = {
  balances: [{ currency: "EUR", availableAmount: 90_000, pendingAmount: 0 }],
  payouts: [],
  payoutsNextCursor: null,
};

const read = async (
  options: {
    access?: "full" | "shared";
    kind?: "full" | "express" | "none" | null;
    accountId?: string | null;
    chargesEnabled?: boolean;
    connectConfigured?: boolean;
  } = {},
) => {
  const reads: string[] = [];
  const view = await readStoreStripeAccountView(
    {
      accountId: options.accountId === undefined ? "acct_shared" : options.accountId,
      chargesEnabled: options.chargesEnabled ?? true,
      connectConfigured: options.connectConfigured ?? true,
    },
    {
      readAccess: async (accountId) => {
        reads.push(`access:${accountId}`);
        return options.access ?? "full";
      },
      readFinances: async (accountId) => {
        reads.push(`finances:${accountId}`);
        return FINANCES;
      },
      readDashboardKind: async (accountId) => {
        reads.push(`kind:${accountId}`);
        return options.kind === undefined ? "express" : options.kind;
      },
    },
  );
  return { view, reads };
};

test("a member who may see the account whole: its finances and its dashboard", async () => {
  assert.deepEqual(await read(), {
    view: { shared: false, finances: FINANCES, dashboardOpenable: true },
    reads: ["access:acct_shared", "finances:acct_shared", "kind:acct_shared"],
  });
});

test("an account another store shares, which the member does not manage: neither read nor shown", async () => {
  assert.deepEqual(await read({ access: "shared" }), {
    view: { shared: true, finances: null, dashboardOpenable: false },
    reads: ["access:acct_shared"],
  });
});

test("an account Stripe gives no dashboard: its finances, no dashboard button", async () => {
  assert.deepEqual((await read({ kind: "none" })).view, {
    shared: false,
    finances: FINANCES,
    dashboardOpenable: false,
  });
  // A kind Stripe did not tell: the button stays, the link is checked again.
  assert.equal((await read({ kind: null })).view.dashboardOpenable, true);
});

test("no account, no Stripe Connect, or no charges yet: Stripe is not read", async () => {
  assert.deepEqual(await read({ accountId: null }), {
    view: { shared: false, finances: null, dashboardOpenable: false },
    reads: [],
  });
  for (const options of [{ connectConfigured: false }, { chargesEnabled: false }]) {
    assert.deepEqual(
      await read(options),
      {
        view: { shared: false, finances: null, dashboardOpenable: true },
        reads: ["access:acct_shared"],
      },
      JSON.stringify(options),
    );
  }
});
