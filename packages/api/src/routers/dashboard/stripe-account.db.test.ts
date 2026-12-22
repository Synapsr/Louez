import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { RouterClient } from "@orpc/server";

import type { StripeAccountLike, StripeConnectClient } from "../../adapters/stripe-connect";
import type { BaseContext } from "../../context";
import { createMemoryStorage } from "../../platform/memory-storage";
import type { ApiEvent, ApiPorts } from "../../platform/ports";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "stripe-account-test-secret";
process.env.NODE_ENV = "test";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A dashboard session, read from a test header: Better Auth stays out.
const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@sa.test` } } : null;
        },
      },
    },
  },
});

// The dashboard's Stripe Connect procedures, on the database with a fake Stripe: the
// onboarding and the dashboard of the store's account, its disconnection, its move to an
// account of its own and the accounts it left. By a member who manages the settings, for
// the store the page showed, and for a whole account only when they manage every store it
// belongs to.

const OWNER = "sa_owner_user_000001";
const MEMBER = "sa_member_user_00001";
const STRANGER = "sa_other_user_000001";
const STORE = "sa_store_a_000000001";
const OTHER_STORE = "sa_store_b_000000001";
const DEMO_STORE = "sa_store_demo_000001";
const NATIVE_APP = "Mozilla/5.0 (iPhone) LouezApp/1.0.0 (ios; protocol 1)";

/** A Stripe client that records what it is asked. */
function fakeStripe() {
  const calls: string[] = [];
  let account: StripeAccountLike = {
    type: "express",
    country: "FR",
    charges_enabled: true,
    payouts_enabled: true,
    details_submitted: true,
  };
  let failing = false;
  let created = 0;
  const ask = (call: string) => {
    calls.push(call);
    if (failing) throw new Error("Stripe is down");
  };
  const client: StripeConnectClient = {
    accounts: {
      create: async () => {
        created += 1;
        ask("create");
        return { id: `acct_new_${created}` };
      },
      retrieve: async (id) => {
        ask(`retrieve ${id}`);
        return account;
      },
      createLoginLink: async (id) => {
        ask(`login ${id}`);
        return { url: `https://connect.stripe.test/express/${id}` };
      },
    },
    paymentIntents: { retrieve: async (id) => ({ id, livemode: false }) },
    charges: { retrieve: async (id) => ({ id, livemode: false }) },
    accountLinks: {
      create: async (params) => {
        ask(`link ${params.account} ${params.return_url} ${params.refresh_url}`);
        return { url: `https://connect.stripe.test/setup/${params.account}` };
      },
    },
  };
  return {
    client,
    calls,
    set: (patch: StripeAccountLike) => {
      account = { ...account, ...patch };
    },
    fail: () => {
      failing = true;
    },
  };
}

describe(
  "the store's Stripe account from the dashboard (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orpc: typeof import("@orpc/server");
    let orm: typeof import("drizzle-orm");
    let router: typeof import("./stripe-account").dashboardStripeAccountRouter;

    let stripe = fakeStripe();
    let configured = true;
    let events: ApiEvent[] = [];
    const back = (path: string, nativeApp: boolean) => `${nativeApp ? "app" : "web"}:${path}`;
    const ports: ApiPorts = {
      planFeatures: async () => ({ apiAccess: true }),
      runReservationEffects: async () => {},
      insurance: { createContract: async () => null, cancelContract: async () => {} },
      newStores: createTestNewStores(),
      dispatchEffects: () => {},
      storage: createMemoryStorage(),
      urls: createTestUrls(),
      afterCommit: (event) => {
        events.push(event);
      },
      stripeConnect: () => (configured ? stripe.client : null),
      stripeAccount: {
        onboardingReturnUrls: ({ next, nativeApp }) => ({
          returnUrl: back(`callback:${next ?? ""}`, nativeApp),
          refreshUrl: back(`refresh:${next ?? ""}`, nativeApp),
        }),
        migrationReturnUrls: ({ storeId, accountId, nativeApp }) => ({
          returnUrl: back(`callback:${accountId}:${storeId}`, nativeApp),
          refreshUrl: back(`refresh:${accountId}:${storeId}`, nativeApp),
        }),
        livemode: () => false,
      },
    };

    before(async () => {
      database = await createTestDatabase("api_stripe_account");
      louezDb = await import("@louez/db");
      orpc = await import("@orpc/server");
      orm = await import("drizzle-orm");
      router = (await import("./stripe-account")).dashboardStripeAccountRouter;
      await louezDb.db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@sa.test" },
        { id: MEMBER, email: "member@sa.test" },
        { id: STRANGER, email: "stranger@sa.test" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      const { db } = louezDb;
      for (const table of [
        louezDb.apiOperations,
        louezDb.billingSyncQueue,
        louezDb.storeStripeAccounts,
        louezDb.storeMembers,
        louezDb.stores,
      ]) {
        await db.delete(table);
      }
      stripe = fakeStripe();
      configured = true;
      events = [];
      await db.insert(louezDb.stores).values([
        {
          id: STORE,
          userId: OWNER,
          name: "A",
          slug: "sa-a",
          email: "a@sa.test",
          stripeAccountId: "acct_active",
          stripeChargesEnabled: true,
          stripeOnboardingComplete: true,
        },
        {
          id: OTHER_STORE,
          userId: STRANGER,
          name: "B",
          slug: "sa-b",
          stripeAccountId: "acct_other",
        },
        {
          id: DEMO_STORE,
          userId: OWNER,
          name: "Demo",
          slug: "sa-demo",
          demoVertical: "surf",
          stripeAccountId: "acct_demo",
        },
      ]);
      await db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: STORE, userId: MEMBER, role: "member" },
        { storeId: OTHER_STORE, userId: STRANGER, role: "owner" },
        { storeId: DEMO_STORE, userId: OWNER, role: "owner" },
      ]);
    });

    const client = (
      options: { user?: string; store?: string; userAgent?: string } = {},
    ): RouterClient<typeof router> => {
      const context: BaseContext = {
        headers: new Headers({
          [SESSION_HEADER]: options.user ?? OWNER,
          cookie: `louez_active_store=${options.store ?? STORE}`,
          ...(options.userAgent ? { "user-agent": options.userAgent } : {}),
        }),
        transport: "rpc",
        ports,
        receipt: {},
      };
      return orpc.createRouterClient(router, { context, path: ["dashboard", "stripeAccount"] });
    };

    /** What the dashboard shows of a refusal: its code and its translation key. */
    const refusal = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (error) {
        assert.ok(error instanceof orpc.ORPCError, String(error));
        const key = typeof error.data?.i18nKey === "string" ? error.data.i18nKey : error.message;
        return `${error.data?.code} ${key}`;
      }
      return assert.fail("the call went through");
    };

    const storeRow = async (id = STORE) => {
      const [row] = await louezDb.db
        .select()
        .from(louezDb.stores)
        .where(orm.eq(louezDb.stores.id, id));
      assert.ok(row);
      return row;
    };
    const pending = () =>
      louezDb.db
        .update(louezDb.stores)
        .set({ stripeChargesEnabled: false, stripeOnboardingComplete: false })
        .where(orm.eq(louezDb.stores.id, STORE));
    /** The other store, which the owner does not manage, on the same account. */
    const shareAccount = () =>
      louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: "acct_active" })
        .where(orm.eq(louezDb.stores.id, OTHER_STORE));
    const addAccount = (
      accountId: string,
      status: "onboarding" | "legacy_refund_only",
      storeId = STORE,
    ) =>
      louezDb.db.insert(louezDb.storeStripeAccounts).values({
        id: `row_${accountId}`.slice(0, 21),
        storeId,
        stripeAccountId: accountId,
        status,
      });
    const steps = () =>
      events.map((event) =>
        event.type === "store.stripeMigrationStep"
          ? [event.step, event.surface ?? null, event.userId]
          : [event.type],
      );

    /** Every procedure of the family, with an input that would go through. */
    const calls = (api: ReturnType<typeof client>, storeId: string) => [
      () => api.openOnboarding({}),
      () => api.openDashboard({}),
      () => api.disconnect({}),
      () => api.openMigration({ storeId, surface: "settings" }),
      () => api.cancelMigration({ accountId: "acct_onboarding" }),
      () => api.dismissMigrationBanner({ storeId }),
      () => api.openLegacyDashboard({ accountId: "acct_left" }),
    ];

    test("a member who does not manage the settings, and a demo store, are refused each step, nothing asked of Stripe", async () => {
      for (const call of calls(client({ user: MEMBER }), STORE)) {
        assert.equal(await refusal(call()), "PERMISSION_DENIED errors.permissionDenied");
      }
      for (const call of calls(client({ store: DEMO_STORE }), DEMO_STORE)) {
        assert.equal(await refusal(call()), "DEMO_STORE_REFUSED errors.demoStoreActionDisabled");
      }
      assert.deepEqual(stripe.calls, []);
      assert.deepEqual(events, []);
      assert.equal((await storeRow()).stripeAccountId, "acct_active");
    });

    test("the onboarding goes to Stripe's own page, and comes back where it was asked from", async () => {
      await pending();
      assert.deepEqual(await client().openOnboarding({ next: "/onboarding/source" }), {
        url: "https://connect.stripe.test/setup/acct_active",
      });
      assert.deepEqual(await client({ userAgent: NATIVE_APP }).openOnboarding({}), {
        url: "https://connect.stripe.test/setup/acct_active",
      });
      assert.deepEqual(
        stripe.calls.filter((call) => call.startsWith("link")),
        [
          "link acct_active web:callback:/onboarding/source web:refresh:/onboarding/source",
          "link acct_active app:callback: app:refresh:",
        ],
      );
      assert.deepEqual(steps(), [["store.stripeAccountChanged"], ["store.stripeAccountChanged"]]);
      // The one-time address is never kept.
      const operations = await louezDb.db.select().from(louezDb.apiOperations);
      assert.equal(operations.length, 2);
      assert.ok(operations.every((row) => row.status === "succeeded" && row.result === null));
    });

    test("an onboarding refused says why: an account that takes payments, a shared one, no Stripe, Stripe down", async () => {
      assert.equal(
        await refusal(client().openOnboarding({})),
        "STRIPE_ALREADY_CONNECTED errors.stripe.alreadyConnected",
      );
      await pending();
      stripe.fail();
      assert.equal(
        await refusal(client().openOnboarding({})),
        "STRIPE_UNAVAILABLE errors.stripe.onboardingFailed",
      );
      configured = false;
      assert.equal(
        await refusal(client().openOnboarding({})),
        "STRIPE_NOT_CONFIGURED errors.stripeNotConfigured",
      );
      configured = true;
      await shareAccount();
      stripe.calls.length = 0;
      assert.equal(
        await refusal(client().openOnboarding({})),
        "PERMISSION_DENIED errors.permissionDenied",
      );
      assert.deepEqual(stripe.calls, []);
      assert.deepEqual(events, []);
    });

    test("the store's Stripe dashboard: only for a member who may see its account whole", async () => {
      await shareAccount();
      assert.equal(
        await refusal(client().openDashboard({})),
        "PERMISSION_DENIED errors.permissionDenied",
      );
      assert.deepEqual(stripe.calls, [], "no login link made");

      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: "acct_other" })
        .where(orm.eq(louezDb.stores.id, OTHER_STORE));
      assert.deepEqual(await client().openDashboard({}), {
        url: "https://connect.stripe.test/express/acct_active",
      });

      stripe.fail();
      assert.equal(
        await refusal(client().openDashboard({})),
        "STRIPE_UNAVAILABLE errors.stripe.dashboardLinkFailed",
      );
      // As before the procedure: the page could not be opened, whatever the reason.
      configured = false;
      assert.equal(
        await refusal(client().openDashboard({})),
        "STRIPE_UNAVAILABLE errors.stripe.dashboardLinkFailed",
      );
      await client().disconnect({});
      assert.equal(
        await refusal(client().openDashboard({})),
        "NO_STRIPE_ACCOUNT errors.noStripeAccount",
      );
    });

    test("disconnecting unlinks the account of the active store only", async () => {
      assert.deepEqual(await client().disconnect({}), { success: true });
      const row = await storeRow();
      assert.deepEqual(
        [row.stripeAccountId, row.stripeChargesEnabled, row.stripeOnboardingComplete],
        [null, false, false],
      );
      assert.equal((await storeRow(OTHER_STORE)).stripeAccountId, "acct_other");
      assert.deepEqual(steps(), [["store.stripeAccountChanged"]]);
      assert.deepEqual(stripe.calls, []);
    });

    test("the move to an account of the store's own: Stripe's onboarding for it, counted once per start", async () => {
      assert.deepEqual(
        await client().openMigration({ storeId: STORE, surface: "dashboard_banner" }),
        {
          url: "https://connect.stripe.test/setup/acct_new_1",
        },
      );
      assert.equal(
        stripe.calls.at(-1),
        `link acct_new_1 web:callback:acct_new_1:${STORE} web:refresh:acct_new_1:${STORE}`,
      );
      await client().openMigration({ storeId: STORE, surface: "settings" });
      assert.deepEqual(steps(), [
        ["started", "dashboard_banner", OWNER],
        ["resumed", "settings", OWNER],
      ]);
      assert.equal((await storeRow()).stripeAccountId, "acct_active");
    });

    test("another store opened in another tab since: refused, nothing asked of Stripe, nothing closed", async () => {
      for (const surface of ["settings", "dashboard_banner", "refund_block"] as const) {
        assert.equal(
          await refusal(client().openMigration({ storeId: OTHER_STORE, surface })),
          "ACTIVE_STORE_CHANGED errors.activeStoreChanged",
        );
      }
      assert.equal(
        await refusal(client().dismissMigrationBanner({ storeId: OTHER_STORE })),
        "ACTIVE_STORE_CHANGED errors.activeStoreChanged",
      );
      assert.deepEqual(stripe.calls, []);
      assert.deepEqual(events, []);
      for (const id of [STORE, OTHER_STORE]) {
        assert.equal((await storeRow(id)).stripeMigrationBannerDismissedAt, null);
      }
    });

    test("the home's banner is closed for the store the page showed", async () => {
      assert.deepEqual(await client().dismissMigrationBanner({ storeId: STORE }), {
        success: true,
      });
      assert.ok((await storeRow()).stripeMigrationBannerDismissedAt);
      assert.deepEqual(steps(), [["prompt_dismissed", "dashboard_banner", OWNER]]);
    });

    test("giving up the move says what it found, and counts a cancellation only", async () => {
      await addAccount("acct_onboarding", "onboarding");
      await addAccount("acct_theirs", "onboarding", OTHER_STORE);
      const cancel = (accountId: string) => client().cancelMigration({ accountId });
      assert.deepEqual(await cancel("acct_theirs"), { outcome: "gone" }, "another store's");
      assert.deepEqual(await cancel(" "), { outcome: "gone" });
      assert.deepEqual(await cancel("acct_active"), { outcome: "switched" });
      assert.deepEqual(await cancel("acct_onboarding"), { outcome: "canceled" });
      assert.deepEqual(await cancel("acct_onboarding"), { outcome: "gone" });
      assert.deepEqual(
        steps().filter(([step]) => step === "canceled"),
        [["canceled", null, OWNER]],
      );
      assert.equal(events.length, 5, "each answer revalidates the pages");
    });

    test("the Stripe space of an account the store left: that account only, whole", async () => {
      await addAccount("acct_left", "legacy_refund_only");
      await addAccount("acct_their_left", "legacy_refund_only", OTHER_STORE);
      for (const accountId of ["acct_active", "acct_their_left", "acct_unknown", ""]) {
        assert.equal(
          await refusal(client().openLegacyDashboard({ accountId })),
          "NO_STRIPE_ACCOUNT errors.noStripeAccount",
          accountId,
        );
      }
      assert.deepEqual(await client().openLegacyDashboard({ accountId: "acct_left" }), {
        url: "https://connect.stripe.test/express/acct_left",
      });

      // An account Stripe gives no dashboard has none to open.
      stripe.set({ type: "custom" });
      assert.equal(
        await refusal(client().openLegacyDashboard({ accountId: "acct_left" })),
        "STRIPE_UNAVAILABLE errors.stripe.dashboardLinkFailed",
      );

      stripe.calls.length = 0;
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: "acct_left" })
        .where(orm.eq(louezDb.stores.id, OTHER_STORE));
      assert.equal(
        await refusal(client().openLegacyDashboard({ accountId: "acct_left" })),
        "PERMISSION_DENIED errors.permissionDenied",
      );
      assert.deepEqual(stripe.calls, []);
    });
  },
);
