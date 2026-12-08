import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { ConnectAccountStatus } from "@louez/api/adapters/stripe-connect";
import { apiError } from "@louez/api/platform/errors";
import type {
  ConnectMigrationCompletion,
  StoreStripeMigrationState,
} from "@louez/api/services/stripe-connect";

import {
  STRIPE_MIGRATION_BANNER_DISMISS_DAYS,
  isLegacyStripeAccountVisible,
  isStripeMigrationBannerDismissed,
  readStripeAccountMigrationOffer,
  readVisibleLegacyStripeAccounts,
  resolveStripeMigrationReturn,
  switchFailureReasonCode,
  switchedBeforeReturn,
} from "./account-migration-core";

// Who the dashboard offers the store's own Stripe account to, when the home's banner
// shows, which accounts the store left still show, and what the return from Stripe's
// onboarding says: the rules, with Stripe and the database replaced.

const DAY_MS = 86_400_000;
const NOW = new Date("2027-03-10T12:00:00.000Z");

describe("the offer of the store's own Stripe account", () => {
  const ACCOUNTS: Record<string, { type?: string; controller?: unknown }> = {
    acct_express: { type: "express" },
    acct_custom: { type: "custom" },
    acct_losses: { type: "none", controller: { losses: { payments: "application" } } },
    acct_standard: { type: "standard" },
  };

  const offerFor = async (
    overrides: Partial<{
      connectConfigured: boolean;
      activeAccountId: string | null;
      canManageSettings: boolean;
      onboarding: boolean;
      deauthorized: boolean;
      readFails: boolean;
    }> = {},
  ) => {
    const reads: string[] = [];
    const failures: unknown[] = [];
    const options = {
      connectConfigured: true,
      activeAccountId: "acct_express",
      canManageSettings: true,
      onboarding: false,
      deauthorized: false,
      readFails: false,
      ...overrides,
    };
    const offer = await readStripeAccountMigrationOffer(
      {
        storeId: "store_1",
        connectConfigured: options.connectConfigured,
        activeAccountId: options.activeAccountId,
        canManageSettings: options.canManageSettings,
      },
      {
        readAccount: async (accountId) => {
          reads.push(accountId);
          if (options.readFails) throw new Error("Stripe is unreachable");
          const account = ACCOUNTS[accountId];
          assert.ok(account, accountId);
          return account as never;
        },
        readState: async () => ({
          active: options.activeAccountId
            ? {
                accountId: options.activeAccountId,
                activatedAt: null,
                deauthorizedAt: options.deauthorized ? NOW : null,
              }
            : null,
          onboarding: options.onboarding ? { accountId: "acct_standard", createdAt: NOW } : null,
        }),
        onReadFailed: (error) => failures.push(error),
      },
    );
    return { offer, reads, failures };
  };

  test("an account the platform manages, to a member who manages the settings", async () => {
    for (const accountId of ["acct_express", "acct_custom", "acct_losses"]) {
      assert.deepEqual(
        (await offerFor({ activeAccountId: accountId })).offer,
        { onboarding: false },
        accountId,
      );
    }
  });

  test("an onboarding under way: to resume, or to give up", async () => {
    assert.deepEqual((await offerFor({ onboarding: true })).offer, { onboarding: true });
  });

  test("never to a store already on its own Standard account", async () => {
    assert.equal((await offerFor({ activeAccountId: "acct_standard" })).offer, null);
  });

  test("never to a member without manage_settings, nor without Stripe Connect or an account: Stripe is not asked", async () => {
    for (const overrides of [
      { canManageSettings: false },
      { connectConfigured: false },
      { activeAccountId: null },
    ]) {
      const { offer, reads } = await offerFor(overrides);
      assert.equal(offer, null, JSON.stringify(overrides));
      assert.deepEqual(reads, [], JSON.stringify(overrides));
    }
  });

  test("never from an active account Stripe deauthorized: Stripe is not asked", async () => {
    const { offer, reads } = await offerFor({ deauthorized: true });
    assert.equal(offer, null);
    assert.deepEqual(reads, []);
  });

  test("Stripe that cannot be read shows nothing, and says why", async () => {
    const { offer, failures } = await offerFor({ readFails: true });
    assert.equal(offer, null);
    assert.equal(failures.length, 1);
  });
});

describe("the home's banner, closed", () => {
  test("stays closed 30 days, then shows again", () => {
    assert.equal(STRIPE_MIGRATION_BANNER_DISMISS_DAYS, 30);
    assert.equal(isStripeMigrationBannerDismissed(null, NOW), false);
    assert.equal(isStripeMigrationBannerDismissed(new Date(NOW.getTime() - DAY_MS), NOW), true);
    assert.equal(
      isStripeMigrationBannerDismissed(new Date(NOW.getTime() - 30 * DAY_MS + 1_000), NOW),
      true,
    );
    assert.equal(
      isStripeMigrationBannerDismissed(new Date(NOW.getTime() - 30 * DAY_MS), NOW),
      false,
    );
  });
});

describe("an account the store left, in its payment settings", () => {
  const empty = [{ currency: "EUR", availableAmount: 0, pendingAmount: 0 }];

  test("shown while money is on it, available or pending, in any currency", () => {
    const shown = (balances: typeof empty) =>
      isLegacyStripeAccountVisible({ exposure: { exposed: false }, balances });
    assert.equal(shown([{ currency: "EUR", availableAmount: 1_250, pendingAmount: 0 }]), true);
    assert.equal(shown([{ currency: "EUR", availableAmount: 0, pendingAmount: 300 }]), true);
    assert.equal(shown([{ currency: "EUR", availableAmount: -500, pendingAmount: 0 }]), true);
    assert.equal(
      shown([...empty, { currency: "USD", availableAmount: 0, pendingAmount: 10 }]),
      true,
    );
  });

  test("shown while Louez's rows tie the store to it, whatever its balance", () => {
    assert.equal(
      isLegacyStripeAccountVisible({ exposure: { exposed: true }, balances: empty }),
      true,
    );
  });

  test("hidden once nothing is left on it and nothing ties the store to it", () => {
    assert.equal(
      isLegacyStripeAccountVisible({ exposure: { exposed: false }, balances: empty }),
      false,
    );
    assert.equal(
      isLegacyStripeAccountVisible({ exposure: { exposed: false }, balances: [] }),
      false,
    );
  });

  test("shown when a read failed: money is never hidden for want of a read", () => {
    assert.equal(
      isLegacyStripeAccountVisible({ exposure: { exposed: false }, balances: null }),
      true,
    );
    assert.equal(isLegacyStripeAccountVisible({ exposure: null, balances: empty }), true);
  });

  test("the accounts shown, each with its balance and Stripe space; the rest skipped unread", async () => {
    const kindsRead: string[] = [];
    const failures: unknown[] = [];
    const views = await readVisibleLegacyStripeAccounts(
      ["acct_money", "acct_empty", "acct_exposed", "acct_unreadable"],
      {
        readExposure: async (accountId) => ({ exposed: accountId === "acct_exposed" }),
        readBalances: async (accountId) => {
          if (accountId === "acct_unreadable") throw new Error("Stripe timed out");
          return accountId === "acct_money"
            ? [{ currency: "EUR", availableAmount: 4_000, pendingAmount: 1_000 }]
            : empty;
        },
        readDashboardKind: async (accountId) => {
          kindsRead.push(accountId);
          if (accountId === "acct_exposed") throw new Error("Stripe timed out");
          return "express";
        },
        onReadFailed: (error) => failures.push(error),
      },
    );
    assert.deepEqual(views, [
      {
        accountId: "acct_money",
        balances: [{ currency: "EUR", availableAmount: 4_000, pendingAmount: 1_000 }],
        dashboardKind: "express",
      },
      { accountId: "acct_exposed", balances: empty, dashboardKind: null },
      { accountId: "acct_unreadable", balances: null, dashboardKind: "express" },
    ]);
    assert.deepEqual(kindsRead.sort(), ["acct_exposed", "acct_money", "acct_unreadable"]);
    assert.equal(failures.length, 2);
  });
});

describe("the return from the onboarding of the store's own account", () => {
  const status = (patch: Partial<ConnectAccountStatus> = {}): ConnectAccountStatus => ({
    country: "FR",
    platformManaged: false,
    chargesEnabled: true,
    payoutsEnabled: true,
    detailsSubmitted: true,
    requirements: { currentlyDue: [], eventuallyDue: [], pastDue: [] },
    ...patch,
  });

  const state = (patch: Partial<StoreStripeMigrationState> = {}): StoreStripeMigrationState => ({
    active: {
      accountId: "acct_express",
      activatedAt: new Date("2026-01-01T00:00:00Z"),
      deauthorizedAt: null,
    },
    onboarding: { accountId: "acct_standard", createdAt: new Date("2027-03-08T00:00:00Z") },
    legacyAccounts: [],
    ...patch,
  });

  const run = async (options: {
    state: StoreStripeMigrationState;
    status?: ConnectAccountStatus | Error;
    completion?: ConnectMigrationCompletion | Error;
  }) => {
    const calls: Array<[string, ...unknown[]]> = [];
    const outcome = await resolveStripeMigrationReturn(
      {
        storeId: "store_1",
        state: options.state,
        now: NOW,
      },
      {
        readStatus: async (accountId) => {
          calls.push(["readStatus", accountId]);
          if (options.status instanceof Error) throw options.status;
          return options.status ?? status();
        },
        complete: async (input) => {
          calls.push(["complete", input.accountId, input.status.chargesEnabled]);
          if (options.completion instanceof Error) throw options.completion;
          assert.ok(options.completion, "no switch expected");
          return options.completion;
        },
        dispatch: (effectIds) => {
          calls.push(["dispatch", effectIds]);
        },
        onSwitchFailed: async (error) => {
          calls.push(["switchFailed", error instanceof Error ? error.message : error]);
        },
        onReadFailed: (error) => {
          calls.push(["readFailed", error instanceof Error ? error.message : error]);
        },
      },
    );
    return { outcome, calls };
  };

  const switched = (payoutsEnabled: boolean): ConnectMigrationCompletion => ({
    switched: true,
    previousAccountId: "acct_express",
    newAccountId: "acct_standard",
    startedAt: new Date("2027-03-08T00:00:00Z"),
    payoutsEnabled,
    effectIds: ["fx_completed", "fx_email"],
  });

  test("charges enabled: it switches, and the rows the switch queued are sent", async () => {
    const { outcome, calls } = await run({ state: state(), completion: switched(true) });
    assert.deepEqual(outcome, { kind: "switched", payoutsEnabled: true });
    assert.deepEqual(calls, [
      ["readStatus", "acct_standard"],
      ["complete", "acct_standard", true],
      ["dispatch", ["fx_completed", "fx_email"]],
    ]);
  });

  test("payouts Stripe has not enabled yet are said", async () => {
    const { outcome } = await run({
      state: state(),
      status: status({ payoutsEnabled: false }),
      completion: switched(false),
    });
    assert.deepEqual(outcome, { kind: "switched", payoutsEnabled: false });
  });

  test("the webhook switched between the read and the switch: the same news, nothing sent twice", async () => {
    const { outcome, calls } = await run({
      state: state(),
      completion: { switched: false, alreadyActive: true },
    });
    assert.deepEqual(outcome, { kind: "switched", payoutsEnabled: true });
    assert.equal(
      calls.some(([name]) => name === "dispatch"),
      false,
    );
  });

  test("the webhook switched before the return: the active account's news, never an error", async () => {
    const { outcome, calls } = await run({
      state: state({
        onboarding: null,
        active: {
          accountId: "acct_standard",
          activatedAt: new Date(NOW.getTime() - 60_000),
          deauthorizedAt: null,
        },
        legacyAccounts: [{ accountId: "acct_express", activatedAt: null, deauthorizedAt: null }],
      }),
      status: status({ payoutsEnabled: false }),
    });
    assert.deepEqual(outcome, { kind: "switched", payoutsEnabled: false });
    assert.deepEqual(calls, [["readStatus", "acct_standard"]]);
  });

  test("switched before the return, Stripe unreadable: the news without the payouts line", async () => {
    const { outcome } = await run({
      state: state({
        onboarding: null,
        active: {
          accountId: "acct_standard",
          activatedAt: new Date(NOW.getTime() - 60_000),
          deauthorizedAt: null,
        },
        legacyAccounts: [{ accountId: "acct_express", activatedAt: null, deauthorizedAt: null }],
      }),
      status: new Error("Stripe timed out"),
    });
    assert.deepEqual(outcome, { kind: "switched", payoutsEnabled: null });
  });

  test("charges not enabled yet: still onboarding, the active account takes payments", async () => {
    const { outcome } = await run({
      state: state(),
      status: status({ chargesEnabled: false }),
      completion: { switched: false, reason: "charges_not_enabled" },
    });
    assert.deepEqual(outcome, { kind: "onboarding" });
  });

  test("a switch that fails unexpectedly is counted, and reads as still onboarding", async () => {
    const { outcome, calls } = await run({
      state: state(),
      completion: new Error("Deadlock found when trying to get lock"),
    });
    assert.deepEqual(outcome, { kind: "onboarding" });
    assert.deepEqual(calls.at(-1), ["switchFailed", "Deadlock found when trying to get lock"]);
  });

  test("Stripe unreadable: still onboarding, nothing switched", async () => {
    const { outcome, calls } = await run({ state: state(), status: new Error("Stripe timed out") });
    assert.deepEqual(outcome, { kind: "onboarding" });
    assert.deepEqual(calls, [
      ["readStatus", "acct_standard"],
      ["readFailed", "Stripe timed out"],
    ]);
  });

  test("given up meanwhile, or nothing to say: none", async () => {
    assert.deepEqual(
      (await run({ state: state(), completion: { switched: false, reason: "not_onboarding" } }))
        .outcome,
      { kind: "none" },
    );
    // Nothing onboarding, no account left: no switch to tell.
    assert.deepEqual((await run({ state: state({ onboarding: null }) })).outcome, { kind: "none" });
  });
});

describe("a switch before the return", () => {
  const left = [{ accountId: "acct_express", activatedAt: null, deauthorizedAt: null }];
  const activatedAgo = (ms: number) => ({
    accountId: "acct_standard",
    activatedAt: new Date(NOW.getTime() - ms),
    deauthorizedAt: null,
  });

  test("an account left, nothing onboarding, the active one taken over recently", () => {
    assert.equal(
      switchedBeforeReturn(
        { active: activatedAgo(60_000), onboarding: null, legacyAccounts: left },
        NOW,
      ),
      true,
    );
  });

  test("not when the switch is old, nothing was left, or something still onboards", () => {
    assert.equal(
      switchedBeforeReturn(
        { active: activatedAgo(2 * DAY_MS), onboarding: null, legacyAccounts: left },
        NOW,
      ),
      false,
    );
    assert.equal(
      switchedBeforeReturn(
        { active: activatedAgo(60_000), onboarding: null, legacyAccounts: [] },
        NOW,
      ),
      false,
    );
    assert.equal(
      switchedBeforeReturn(
        {
          active: activatedAgo(60_000),
          onboarding: { accountId: "acct_next", createdAt: NOW },
          legacyAccounts: left,
        },
        NOW,
      ),
      false,
    );
    assert.equal(
      switchedBeforeReturn(
        {
          active: { accountId: "acct", activatedAt: null, deauthorizedAt: null },
          onboarding: null,
          legacyAccounts: left,
        },
        NOW,
      ),
      false,
    );
  });
});

describe("the code a failed switch is counted with", () => {
  test("an API error's code, the database's own code, else unexpected; never a message", () => {
    assert.equal(
      switchFailureReasonCode(apiError("CONFLICT", "NO_STRIPE_ACCOUNT", { message: "x" })),
      "NO_STRIPE_ACCOUNT",
    );
    assert.equal(
      switchFailureReasonCode(Object.assign(new Error("Deadlock"), { code: "ER_LOCK_DEADLOCK" })),
      "ER_LOCK_DEADLOCK",
    );
    assert.equal(
      switchFailureReasonCode(new Error("Lost connection for jane@example.test")),
      "unexpected",
    );
    assert.equal(
      switchFailureReasonCode(Object.assign(new Error("x"), { code: "a person typed this" })),
      "unexpected",
    );
    assert.equal(switchFailureReasonCode("boom"), "unexpected");
  });
});
