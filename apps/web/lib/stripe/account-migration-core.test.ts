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
  legacyStripeAccountAccess,
  readStripeAccountMigrationOffer,
  readVisibleLegacyStripeAccounts,
  resolveStripeMigrationRefresh,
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
      /** The active account the snapshot of the store's accounts holds; the loaded one by default. */
      snapshotAccountId: string | null;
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
    const snapshotAccountId =
      "snapshotAccountId" in overrides ? options.snapshotAccountId : options.activeAccountId;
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
          active: snapshotAccountId
            ? {
                accountId: snapshotAccountId,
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
        { onboardingAccountId: null },
        accountId,
      );
    }
  });

  test("an onboarding under way, named: to resume, or to give up", async () => {
    assert.deepEqual((await offerFor({ onboarding: true })).offer, {
      onboardingAccountId: "acct_standard",
    });
  });

  test("Stripe is asked about the active account of the snapshot, not one loaded before it", async () => {
    // The webhook switched to the Standard account after the page loaded the store.
    const switched = await offerFor({
      activeAccountId: "acct_express",
      snapshotAccountId: "acct_standard",
    });
    assert.equal(switched.offer, null);
    assert.deepEqual(switched.reads, ["acct_standard"]);

    // The snapshot holds no active account (disconnected meanwhile): nothing is asked.
    const disconnected = await offerFor({
      activeAccountId: "acct_express",
      snapshotAccountId: null,
    });
    assert.equal(disconnected.offer, null);
    assert.deepEqual(disconnected.reads, []);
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
        readAccess: async () => "full",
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
        shared: false,
        balances: [{ currency: "EUR", availableAmount: 4_000, pendingAmount: 1_000 }],
        dashboardKind: "express",
      },
      { accountId: "acct_exposed", shared: false, balances: empty, dashboardKind: null },
      { accountId: "acct_unreadable", shared: false, balances: null, dashboardKind: "express" },
    ]);
    assert.deepEqual(kindsRead.sort(), ["acct_exposed", "acct_money", "acct_unreadable"]);
    assert.equal(failures.length, 2);
  });
});

describe("an account the store left, shared with other stores", () => {
  const STORE_A = "store_a";
  const STORE_B = "store_b";
  const SHARED = "acct_shared";
  // Store A moved to its own account; store B still takes its payments on the shared one.
  const linkedStores = [
    { storeId: STORE_B, status: "active" as const },
    { storeId: STORE_A, status: "legacy_refund_only" as const },
  ];

  test("the member sees its balance and Stripe space only when they manage every other store on it", () => {
    const access = (managed: string[]) =>
      legacyStripeAccountAccess({
        storeId: STORE_A,
        linkedStores,
        managedStoreIds: new Set(managed),
      });
    assert.equal(access([STORE_A]), "shared");
    assert.equal(access([STORE_A, STORE_B]), "full");
    // Only the store's own: nothing else to guard.
    assert.equal(
      legacyStripeAccountAccess({
        storeId: STORE_A,
        linkedStores: [{ storeId: STORE_A, status: "legacy_refund_only" }],
        managedStoreIds: new Set([STORE_A]),
      }),
      "full",
    );
    // A store that only gave up onboarding it has nothing there.
    assert.equal(
      legacyStripeAccountAccess({
        storeId: STORE_A,
        linkedStores: [...linkedStores.slice(1), { storeId: STORE_B, status: "canceled" }],
        managedStoreIds: new Set([STORE_A]),
      }),
      "full",
    );
    // A store that left it too still has its money there.
    assert.equal(
      legacyStripeAccountAccess({
        storeId: STORE_A,
        linkedStores: [
          ...linkedStores.slice(1),
          { storeId: STORE_B, status: "legacy_refund_only" },
        ],
        managedStoreIds: new Set([STORE_A]),
      }),
      "shared",
    );
  });

  const readShared = async (access: "full" | "shared" | Error, exposed: boolean) => {
    const stripeReads: string[] = [];
    const views = await readVisibleLegacyStripeAccounts([SHARED], {
      readAccess: async () => {
        if (access instanceof Error) throw access;
        return access;
      },
      readExposure: async () => ({ exposed }),
      readBalances: async (accountId) => {
        stripeReads.push(`balance:${accountId}`);
        return [{ currency: "EUR", availableAmount: 90_000, pendingAmount: 0 }];
      },
      readDashboardKind: async (accountId) => {
        stripeReads.push(`dashboard:${accountId}`);
        return "express";
      },
    });
    return { views, stripeReads };
  };

  test("a member of one store only: the store's tie shows, never the account's balance or space", async () => {
    const { views, stripeReads } = await readShared("shared", true);
    assert.deepEqual(views, [
      { accountId: SHARED, shared: true, balances: null, dashboardKind: null },
    ]);
    assert.deepEqual(stripeReads, [], "the whole account's balance is never read for them");
  });

  test("a member of one store only, nothing of the store's on it: not shown, nothing read", async () => {
    assert.deepEqual(await readShared("shared", false), { views: [], stripeReads: [] });
  });

  test("an access that cannot be read counts as shared", async () => {
    const { views, stripeReads } = await readShared(new Error("database timed out"), true);
    assert.deepEqual(views, [
      { accountId: SHARED, shared: true, balances: null, dashboardKind: null },
    ]);
    assert.deepEqual(stripeReads, []);
  });

  test("a member who manages both stores: the balance and the Stripe space", async () => {
    const { views, stripeReads } = await readShared("full", false);
    assert.deepEqual(views, [
      {
        accountId: SHARED,
        shared: false,
        balances: [{ currency: "EUR", availableAmount: 90_000, pendingAmount: 0 }],
        dashboardKind: "express",
      },
    ]);
    assert.deepEqual(stripeReads, [`balance:${SHARED}`, `dashboard:${SHARED}`]);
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
    /** The account the return names; the onboarding the store started by default. */
    accountId?: string | null;
    canManageSettings?: boolean;
    status?: ConnectAccountStatus | Error;
    completion?: ConnectMigrationCompletion | Error;
  }) => {
    const calls: Array<[string, ...unknown[]]> = [];
    const outcome = await resolveStripeMigrationReturn(
      {
        storeId: "store_1",
        canManageSettings: options.canManageSettings ?? true,
        accountId: options.accountId === undefined ? "acct_standard" : options.accountId,
        now: NOW,
      },
      {
        readState: async (storeId) => {
          calls.push(["readState", storeId]);
          return options.state;
        },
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
      ["readState", "store_1"],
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
    assert.deepEqual(calls, [
      ["readState", "store_1"],
      ["readStatus", "acct_standard"],
    ]);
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
      ["readState", "store_1"],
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

  const readsOnly = (calls: Array<[string, ...unknown[]]>) =>
    calls.filter(([name]) => name !== "readState");

  test("a return naming another store's onboarding finishes nothing on the store open", async () => {
    // Store B is open; the return names store A's onboarding (the member declined the
    // switch to A, or may not open it).
    const { outcome, calls } = await run({
      state: state({
        onboarding: { accountId: "acct_storeB_onboarding", createdAt: NOW },
      }),
      accountId: "acct_standard",
    });
    assert.deepEqual(outcome, { kind: "none" });
    assert.deepEqual(readsOnly(calls), [], "neither Stripe nor the switch is reached");
  });

  test("a return naming an onboarding replaced or given up since finishes nothing", async () => {
    const replaced = await run({
      state: state({ onboarding: { accountId: "acct_replacement", createdAt: NOW } }),
      accountId: "acct_standard",
    });
    assert.deepEqual(replaced.outcome, { kind: "none" });
    assert.deepEqual(readsOnly(replaced.calls), []);

    const givenUp = await run({ state: state({ onboarding: null }), accountId: "acct_standard" });
    assert.deepEqual(givenUp.outcome, { kind: "none" });
    assert.deepEqual(readsOnly(givenUp.calls), []);
  });

  test("a recent switch to another account than the one named is not this return's news", async () => {
    const { outcome, calls } = await run({
      state: state({
        onboarding: null,
        active: {
          accountId: "acct_other",
          activatedAt: new Date(NOW.getTime() - 60_000),
          deauthorizedAt: null,
        },
        legacyAccounts: [{ accountId: "acct_express", activatedAt: null, deauthorizedAt: null }],
      }),
      accountId: "acct_standard",
    });
    assert.deepEqual(outcome, { kind: "none" });
    assert.deepEqual(readsOnly(calls), []);
  });

  test("a member who does not manage the store's settings, or a return naming no account, reads nothing", async () => {
    for (const options of [{ canManageSettings: false }, { accountId: null }]) {
      const { outcome, calls } = await run({ state: state(), ...options });
      assert.deepEqual(outcome, { kind: "none" }, JSON.stringify(options));
      assert.deepEqual(calls, [], JSON.stringify(options));
    }
  });
});

describe("the refresh of an expired onboarding link", () => {
  const run = async (options: {
    onboardingAccountId: string | null;
    accountId?: string | null;
    canManageSettings?: boolean;
    linkFails?: boolean;
  }) => {
    const calls: string[] = [];
    const refresh = await resolveStripeMigrationRefresh(
      {
        storeId: "store_a",
        canManageSettings: options.canManageSettings ?? true,
        accountId: options.accountId === undefined ? "acct_a" : options.accountId,
      },
      {
        readState: async (storeId) => {
          calls.push(`state:${storeId}`);
          return {
            onboarding: options.onboardingAccountId
              ? { accountId: options.onboardingAccountId, createdAt: NOW }
              : null,
          };
        },
        createLink: async (accountId) => {
          calls.push(`link:${accountId}`);
          if (options.linkFails) throw new Error("Stripe timed out");
          return `https://connect.stripe.test/onboarding/${accountId}`;
        },
        onLinkFailed: () => calls.push("linkFailed"),
      },
    );
    return { refresh, calls };
  };

  test("a new link for the onboarding named, while the store still onboards it", async () => {
    assert.deepEqual(await run({ onboardingAccountId: "acct_a" }), {
      refresh: { kind: "link", url: "https://connect.stripe.test/onboarding/acct_a" },
      calls: ["state:store_a", "link:acct_a"],
    });
  });

  test("never a link for another store's onboarding, nor one replaced or given up", async () => {
    for (const onboardingAccountId of ["acct_store_b", "acct_replacement", null]) {
      assert.deepEqual(
        await run({ onboardingAccountId }),
        { refresh: { kind: "none" }, calls: ["state:store_a"] },
        String(onboardingAccountId),
      );
    }
  });

  test("a member who does not manage the store's settings, or a URL naming no account, gets nothing", async () => {
    for (const options of [{ canManageSettings: false }, { accountId: null }]) {
      assert.deepEqual(await run({ onboardingAccountId: "acct_a", ...options }), {
        refresh: { kind: "none" },
        calls: [],
      });
    }
  });

  test("Stripe makes no link: said, and nothing else is tried", async () => {
    assert.deepEqual(await run({ onboardingAccountId: "acct_a", linkFails: true }), {
      refresh: { kind: "failed" },
      calls: ["state:store_a", "link:acct_a", "linkFailed"],
    });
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
