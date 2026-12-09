import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { and, eq } from "drizzle-orm";
import { MySql2Session } from "drizzle-orm/mysql2";

import {
  createTestDatabase,
  readLockWaiters,
  skipWithoutTestDatabase,
  type TestDatabase,
  waitForLockWaits,
} from "@louez/db/testing";

import type {
  StripeAccountCreateParams,
  StripeAccountLike,
  StripeConnectClient,
} from "../adapters/stripe-connect";
import { isApiError } from "../platform/errors";
import { createTestUrls } from "../platform/test-urls";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A store moves from an account the platform manages to a Standard account of its
// own without a pause. The new account is onboarded while the active one keeps taking
// payments; once Stripe enables its charges, one transaction makes it the store's
// active account, leaves the old one `legacy_refund_only` and names it on the store's
// Stripe payments that named no account. Giving up, disconnecting, and Stripe's
// deauthorization each keep what ties the store to the accounts it had.

const STORE = "scm_store_0000000001";
const OTHER_STORE = "scm_store_0000000002";
const OWNER = "scm_owner";
const EXPRESS = "acct_scm_express";
const OTHER_ACCOUNT = "acct_scm_other_store";

/** A fake of Stripe Connect: the accounts it has, and what Louez asked it. */
function fakeConnect() {
  const accounts = new Map<string, StripeAccountLike>([
    [EXPRESS, { type: "express", country: "FR", charges_enabled: true }],
  ]);
  const created: StripeAccountCreateParams[] = [];
  /** The onboarding links asked for, with the URLs they come back to. */
  const links: Array<{ account: string; return_url: string; refresh_url: string }> = [];
  let next = 0;
  const client: StripeConnectClient = {
    accounts: {
      create: async (params) => {
        created.push(params);
        const id = `acct_scm_standard_${++next}`;
        accounts.set(id, { type: "standard", country: params.country, charges_enabled: false });
        return { id };
      },
      retrieve: async (id) => {
        const account = accounts.get(id);
        if (!account) throw new Error(`No such account: ${id}`);
        return account;
      },
      createLoginLink: async (id) => ({ url: `https://connect.stripe.test/login/${id}` }),
    },
    paymentIntents: {
      retrieve: async (id) => ({ id, livemode: false }),
    },
    charges: {
      retrieve: async (id) => ({ id, livemode: false }),
    },
    accountLinks: {
      create: async ({ account, return_url, refresh_url }) => {
        links.push({ account, return_url, refresh_url });
        return { url: `https://connect.stripe.test/onboarding/${account}` };
      },
    },
  };
  return { client, accounts, created, links };
}

/** The return and refresh URLs of an onboarding, as the dashboard names its attempt. */
const returnUrlsOf = (accountId: string) => ({
  returnUrl: `https://app.louez.test/return?account=${accountId}`,
  refreshUrl: `https://app.louez.test/refresh?account=${accountId}`,
});

const returnUrlsAsStripe = (accountId: string) => {
  const { returnUrl, refreshUrl } = returnUrlsOf(accountId);
  return { return_url: returnUrl, refresh_url: refreshUrl };
};

describe("Stripe Connect account migration (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let connect: typeof import("./stripe-connect");
  let platformStaff: typeof import("../platform/platform-staff");
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(12, "0")}`;

  before(async () => {
    database = await createTestDatabase("stripe_connect_migration");
    louezDb = await import("@louez/db");
    connect = await import("./stripe-connect");
    platformStaff = await import("../platform/platform-staff");
    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "scm@scm.test" });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    const { db } = louezDb;
    await db.delete(louezDb.paymentDisputes);
    await db.delete(louezDb.paymentRefundOperations);
    await db.delete(louezDb.payments);
    await db.delete(louezDb.reservationActivity);
    await db.delete(louezDb.reservations);
    await db.delete(louezDb.apiEffects);
    await db.delete(louezDb.stores);
    await db.insert(louezDb.stores).values([
      {
        id: STORE,
        userId: OWNER,
        name: "Migrating store",
        slug: "scm-store",
        stripeAccountId: EXPRESS,
        stripeChargesEnabled: true,
        stripeOnboardingComplete: true,
        stripeConnectCompletedAt: new Date("2026-01-01T00:00:00Z"),
      },
      {
        id: OTHER_STORE,
        userId: OWNER,
        name: "Other store",
        slug: "scm-other",
        stripeAccountId: OTHER_ACCOUNT,
        stripeChargesEnabled: true,
      },
    ]);
    await db.insert(louezDb.storeStripeAccounts).values([
      { id: nextId("ssa"), storeId: STORE, stripeAccountId: EXPRESS, status: "active" },
      { id: nextId("ssa"), storeId: OTHER_STORE, stripeAccountId: OTHER_ACCOUNT, status: "active" },
    ]);
  });

  const storeRow = async (id = STORE) => {
    const [row] = await louezDb.db
      .select({
        stripeAccountId: louezDb.stores.stripeAccountId,
        stripeChargesEnabled: louezDb.stores.stripeChargesEnabled,
        stripeOnboardingComplete: louezDb.stores.stripeOnboardingComplete,
      })
      .from(louezDb.stores)
      .where(eq(louezDb.stores.id, id));
    return row;
  };

  const accountRows = async (storeId = STORE) =>
    Object.fromEntries(
      (
        await louezDb.db
          .select({
            accountId: louezDb.storeStripeAccounts.stripeAccountId,
            status: louezDb.storeStripeAccounts.status,
          })
          .from(louezDb.storeStripeAccounts)
          .where(eq(louezDb.storeStripeAccounts.storeId, storeId))
      ).map((row) => [row.accountId, row.status]),
    );

  const accountRow = async (accountId: string, storeId = STORE) => {
    const [row] = await louezDb.db
      .select()
      .from(louezDb.storeStripeAccounts)
      .where(
        and(
          eq(louezDb.storeStripeAccounts.storeId, storeId),
          eq(louezDb.storeStripeAccounts.stripeAccountId, accountId),
        ),
      );
    return row;
  };

  async function reservation(storeId = STORE) {
    const id = nextId("res");
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId,
      customerId: "customer",
      number: id,
      status: "confirmed",
      startDate: new Date("2027-02-01T09:00:00Z"),
      endDate: new Date("2027-02-03T09:00:00Z"),
      subtotalAmount: "80.00",
      depositAmount: "0.00",
      totalAmount: "80.00",
      currency: "EUR",
    });
    return id;
  }

  type PaymentValues = Partial<typeof import("@louez/db").payments.$inferInsert>;

  async function payment(reservationId: string, values: PaymentValues = {}) {
    const id = nextId("pay");
    await louezDb.db.insert(louezDb.payments).values({
      id,
      reservationId,
      amount: "80.00",
      type: "rental",
      method: "stripe",
      status: "completed",
      currency: "EUR",
      ...values,
    });
    return id;
  }

  const paymentAccount = async (id: string) => {
    const [row] = await louezDb.db
      .select({ accountId: louezDb.payments.stripeAccountId })
      .from(louezDb.payments)
      .where(eq(louezDb.payments.id, id));
    return row?.accountId;
  };

  const store = (overrides: Partial<import("./stripe-connect").ConnectStore> = {}) => ({
    id: STORE,
    userId: OWNER,
    name: "Migrating store",
    slug: "scm-store",
    description: null,
    email: "contact@scm.test",
    phone: null,
    settings: { country: "FR" },
    stripeAccountId: EXPRESS,
    stripeChargesEnabled: true,
    ...overrides,
  });

  const start = (client: StripeConnectClient, overrides = {}) =>
    connect.startConnectAccountMigration({
      client,
      store: store(overrides),
      urls: createTestUrls(),
      returnUrls: returnUrlsOf,
    });

  const status = (chargesEnabled: boolean) => ({
    country: "FR",
    platformManaged: false,
    chargesEnabled,
    payoutsEnabled: chargesEnabled,
    detailsSubmitted: true,
    requirements: { currentlyDue: [], eventuallyDue: [], pastDue: [] },
  });

  const refusedWith = (code: string) => (error: unknown) =>
    isApiError(error) && error.data.code === code;

  /** The outbox rows queued for the store, oldest first: their type and payload. */
  const queuedEffects = async (storeId = STORE) =>
    (
      await louezDb.db
        .select({
          id: louezDb.apiEffects.id,
          type: louezDb.apiEffects.type,
          payload: louezDb.apiEffects.payload,
        })
        .from(louezDb.apiEffects)
        .where(eq(louezDb.apiEffects.storeId, storeId))
        .orderBy(louezDb.apiEffects.seq)
    ).map((row) => ({ id: row.id, type: row.type, payload: row.payload }));

  test("an account the platform manages: a Standard account opens, the active one untouched", async () => {
    const { client, created } = fakeConnect();
    const started = await start(client);

    assert.equal(started.resumed, false);
    assert.equal(created.length, 1);
    assert.equal(created[0]?.type, "standard");
    assert.equal(created[0]?.country, "FR");
    assert.equal(started.url, `https://connect.stripe.test/onboarding/${started.accountId}`);
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "active",
      [started.accountId]: "onboarding",
    });
    // Zero disruption: the store keeps charging on its Express account.
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    });
  });

  test("started again: the same onboarding resumes, no second account", async () => {
    const { client, created } = fakeConnect();
    const first = await start(client);
    const second = await start(client);
    assert.equal(second.resumed, true);
    assert.equal(second.accountId, first.accountId);
    assert.equal(created.length, 1);
  });

  test("two starts at once open one Standard account, and both answer its link", async () => {
    const { client, created } = fakeConnect();
    const create = client.accounts.create;
    let openAccount = () => {};
    const stripeAnswers = new Promise<void>((resolve) => {
      openAccount = resolve;
    });
    // Stripe takes its time to open the account: the second start comes meanwhile.
    client.accounts.create = async (params) => {
      await stripeAnswers;
      return create(params);
    };
    const both = Promise.all([start(client), start(client)]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    openAccount();
    const [first, second] = await both;

    assert.equal(created.length, 1);
    assert.equal(first.accountId, second.accountId);
    assert.equal(first.url, second.url);
    assert.deepEqual([first.resumed, second.resumed].sort(), [false, true]);
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active", [first.accountId]: "onboarding" });
  });

  test("a start that finds the store's account changed meanwhile opens nothing", async () => {
    const { client, created } = fakeConnect();
    await louezDb.db
      .update(louezDb.stores)
      .set({ stripeAccountId: "acct_scm_moved" })
      .where(eq(louezDb.stores.id, STORE));
    // The store as the caller read it, on its Express account before the move.
    await assert.rejects(start(client), refusedWith("STRIPE_MIGRATION_NOT_ELIGIBLE"));
    await louezDb.db
      .update(louezDb.stores)
      .set({ stripeAccountId: null })
      .where(eq(louezDb.stores.id, STORE));
    await assert.rejects(start(client), refusedWith("NO_STRIPE_ACCOUNT"));
    assert.equal(created.length, 0);
  });

  test("a store that disconnects, or moves, while Stripe opens the account records no onboarding", async () => {
    const cases: ReadonlyArray<readonly [meanwhile: string | null, code: string]> = [
      [null, "NO_STRIPE_ACCOUNT"],
      ["acct_scm_elsewhere", "STRIPE_MIGRATION_NOT_ELIGIBLE"],
    ];
    for (const [meanwhile, code] of cases) {
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: EXPRESS })
        .where(eq(louezDb.stores.id, STORE));
      const { client, created } = fakeConnect();
      const create = client.accounts.create;
      client.accounts.create = async (params) => {
        await louezDb.db
          .update(louezDb.stores)
          .set({ stripeAccountId: meanwhile })
          .where(eq(louezDb.stores.id, STORE));
        return create(params);
      };
      await assert.rejects(start(client), refusedWith(code), code);
      assert.equal(created.length, 1);
      assert.deepEqual(await accountRows(), { [EXPRESS]: "active" });
      // Never recorded: the webhook knows nothing of the account Stripe opened.
      assert.deepEqual(await connect.findConnectAccounts("acct_scm_standard_1"), []);
    }
  });

  test(
    "starts of more stores at once than the pool has connections all end",
    { timeout: 30_000 },
    async () => {
      // More than the pool's ten connections: each start holds one for its lock.
      const count = 12;
      const { client, accounts, created } = fakeConnect();
      const moving = Array.from({ length: count }, (_, index) => {
        const serial = String(index).padStart(2, "0");
        return { id: `scm_pool_store_${serial}`, accountId: `acct_scm_pool_${serial}` };
      });
      for (const { id, accountId } of moving) {
        accounts.set(accountId, { type: "express", country: "FR", charges_enabled: true });
        await louezDb.db.insert(louezDb.stores).values({
          id,
          userId: OWNER,
          name: id,
          slug: id.replace(/_/g, "-"),
          stripeAccountId: accountId,
          stripeChargesEnabled: true,
        });
      }
      const create = client.accounts.create;
      let openAccounts = () => {};
      const stripeAnswers = new Promise<void>((resolve) => {
        openAccounts = resolve;
      });
      client.accounts.create = async (params) => {
        await stripeAnswers;
        return create(params);
      };
      const starts = Promise.all(
        moving.map(({ id, accountId }) =>
          connect.startConnectAccountMigration({
            client,
            store: store({ id, slug: id, stripeAccountId: accountId }),
            urls: createTestUrls(),
            returnUrls: returnUrlsOf,
          }),
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      openAccounts();
      const results = await starts;

      assert.equal(created.length, count);
      assert.equal(new Set(results.map((result) => result.accountId)).size, count);
      assert.ok(results.every((result) => !result.resumed));
    },
  );

  test("an onboarding opened for another country is given up, a new one opens", async () => {
    const { client, created } = fakeConnect();
    const first = await start(client);
    const second = await start(client, { settings: { country: "BE" } });
    assert.equal(second.resumed, false);
    assert.notEqual(second.accountId, first.accountId);
    assert.equal(created.at(-1)?.country, "BE");
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "active",
      [first.accountId]: "canceled",
      [second.accountId]: "onboarding",
    });
  });

  test("an account whose losses the platform covers is eligible, whatever its type", async () => {
    const { client, accounts } = fakeConnect();
    accounts.set(EXPRESS, { controller: { losses: { payments: "application" } }, country: "FR" });
    const started = await start(client);
    assert.equal(started.resumed, false);
  });

  test("a Standard account of the store's own, or none, is refused before Stripe opens anything", async () => {
    const { client, accounts, created } = fakeConnect();
    accounts.set(EXPRESS, {
      type: "standard",
      controller: { losses: { payments: "stripe" } },
      country: "FR",
    });
    await assert.rejects(start(client), refusedWith("STRIPE_MIGRATION_NOT_ELIGIBLE"));
    await assert.rejects(
      start(client, { stripeAccountId: null }),
      refusedWith("NO_STRIPE_ACCOUNT"),
    );
    assert.equal(created.length, 0);
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active" });
  });

  test("Stripe's failure answers STRIPE_UNAVAILABLE and writes nothing", async () => {
    const { client } = fakeConnect();
    client.accounts.create = async () => {
      throw new Error("Stripe is down");
    };
    await assert.rejects(start(client), refusedWith("STRIPE_UNAVAILABLE"));
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active" });
  });

  test("charges not enabled yet: nothing switches, the Express account keeps charging", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const result = await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(false),
    });
    assert.deepEqual(result, { switched: false, reason: "charges_not_enabled" });
    assert.equal((await storeRow())?.stripeAccountId, EXPRESS);
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active", [accountId]: "onboarding" });
  });

  test("charges enabled: one switch, the old account's Stripe payments name it, hand payments stay", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const booking = await reservation();
    const unnamedCharge = await payment(booking, { stripePaymentIntentId: "pi_scm_1" });
    const unnamedRefund = await payment(booking, {
      method: "card",
      type: "rental",
      stripeRefundId: "re_scm_1",
    });
    const cash = await payment(booking, { method: "cash" });
    const transfer = await payment(booking, { method: "transfer" });
    const named = await payment(booking, { stripeAccountId: "acct_scm_named_before" });
    const otherStore = await payment(await reservation(OTHER_STORE), {
      stripeChargeId: "ch_scm_other",
    });

    const result = await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });

    assert.equal(result.switched, true);
    if (!result.switched) return;
    assert.equal(result.previousAccountId, EXPRESS);
    assert.equal(result.newAccountId, accountId);
    assert.equal(result.payoutsEnabled, true);
    assert.ok(result.startedAt instanceof Date);
    // The store had completed Connect before: only the switch's own rows are queued, the
    // completed event on the owner and the owner's e-mail.
    const queued = await queuedEffects();
    assert.deepEqual(
      result.effectIds,
      queued.map((row) => row.id),
    );
    assert.deepEqual(
      queued.map((row) => row.type),
      ["store.lifecycleAnalytics", "store.stripeAccountMigratedEmail"],
    );

    assert.deepEqual(await storeRow(), {
      stripeAccountId: accountId,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    });
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      [accountId]: "active",
    });
    assert.ok((await accountRow(accountId))?.activatedAt instanceof Date);

    assert.equal(await paymentAccount(unnamedCharge), EXPRESS);
    assert.equal(await paymentAccount(unnamedRefund), EXPRESS);
    assert.equal(await paymentAccount(cash), null);
    assert.equal(await paymentAccount(transfer), null);
    assert.equal(await paymentAccount(named), "acct_scm_named_before");
    assert.equal(await paymentAccount(otherStore), null);
    assert.deepEqual(await accountRows(OTHER_STORE), { [OTHER_ACCOUNT]: "active" });

    // The same event again: the account is the active one already.
    assert.deepEqual(
      await connect.completeConnectAccountMigration({
        storeId: STORE,
        accountId,
        status: status(true),
      }),
      { switched: false, alreadyActive: true },
    );
  });

  test("an extension's open attempt or session written before attempts kept their account is named with the account left", async () => {
    const booking = await reservation();
    const otherBooking = await reservation(OTHER_STORE);
    const extension = (values: Record<string, unknown>) => ({
      kind: "rental_extension",
      status: "checkout",
      supplement: 20,
      currency: "EUR",
      ...values,
    });
    const rows = {
      unnamed: { reservationId: booking, metadata: extension({ sessionId: "cs_scm_open" }) },
      refunding: {
        reservationId: booking,
        metadata: extension({ status: "refund_pending", sessionId: "cs_scm_refund" }),
      },
      named: {
        reservationId: booking,
        metadata: extension({ sessionId: "cs_scm_named", stripeAccountId: "acct_scm_else" }),
      },
      // Its session is being created, on the account the store leaves.
      noSession: { reservationId: booking, metadata: extension({}) },
      confirmedNoSession: { reservationId: booking, metadata: extension({ status: "confirmed" }) },
      notExtension: { reservationId: booking, metadata: { kind: "other", sessionId: "cs_x" } },
      otherStore: {
        reservationId: otherBooking,
        metadata: extension({ sessionId: "cs_scm_other" }),
      },
    };
    const ids = Object.fromEntries(Object.keys(rows).map((name) => [name, nextId("act")]));
    for (const [name, row] of Object.entries(rows)) {
      await louezDb.db
        .insert(louezDb.reservationActivity)
        .values({ id: ids[name] ?? "", activityType: "modified", ...row });
    }

    const { client } = fakeConnect();
    const { accountId } = await start(client);
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });

    const accountOf = async (name: string) => {
      const [row] = await louezDb.db
        .select({ metadata: louezDb.reservationActivity.metadata })
        .from(louezDb.reservationActivity)
        .where(eq(louezDb.reservationActivity.id, ids[name] ?? ""));
      return Reflect.get(Object(row?.metadata), "stripeAccountId") ?? null;
    };
    assert.equal(await accountOf("unnamed"), EXPRESS);
    assert.equal(await accountOf("refunding"), EXPRESS);
    assert.equal(await accountOf("named"), "acct_scm_else");
    // Open with no session yet: whoever creates it creates it there, never on the new one.
    assert.equal(await accountOf("noSession"), EXPRESS);
    // Free, or settled: no session to reach.
    assert.equal(await accountOf("confirmedNoSession"), null);
    assert.equal(await accountOf("notExtension"), null);
    assert.equal(await accountOf("otherStore"), null);
  });

  test("the switch locks the reservations it names before their rows: a writer holding one is not deadlocked", async () => {
    const booking = await reservation();
    const unnamed = await payment(booking, { stripePaymentIntentId: "pi_scm_order" });
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const holder = await database.connect();
    try {
      await holder.beginTransaction();
      await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [booking]);
      const switching = connect.completeConnectAccountMigration({
        storeId: STORE,
        accountId,
        status: status(true),
      });
      await waitForLockWaits(holder, database.name, 1);
      const [waiter] = await readLockWaiters(holder, database.name);
      assert.deepEqual(waiter?.waitsFor, [{ table: "reservations", id: booking }]);
      assert.equal(
        waiter?.holds.some((lock) => lock.table === "payments"),
        false,
      );
      // The writer goes on to the reservation's payment, as a checkout's settlement does.
      await holder.query("UPDATE payments SET session_settled_at = NOW() WHERE id = ?", [unnamed]);
      await holder.commit();
      assert.equal((await switching).switched, true);
    } finally {
      await holder.end();
    }
    assert.equal(await paymentAccount(unnamed), EXPRESS);
  });

  test("two completions at once switch once", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const results = await Promise.all([
      connect.completeConnectAccountMigration({ storeId: STORE, accountId, status: status(true) }),
      connect.completeConnectAccountMigration({ storeId: STORE, accountId, status: status(true) }),
    ]);
    assert.equal(results.filter((result) => result.switched).length, 1);
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      [accountId]: "active",
    });
  });

  test("the completed event and the owner's e-mail are queued once, whoever switches and however often", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    // The return from Stripe's onboarding and the account.updated webhook race, then
    // Stripe sends the event again and the person reloads the return page.
    const racing = await Promise.all([
      connect.completeConnectAccountMigration({ storeId: STORE, accountId, status: status(true) }),
      connect.completeConnectAccountMigration({ storeId: STORE, accountId, status: status(true) }),
    ]);
    const again = await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });
    assert.deepEqual(again, { switched: false, alreadyActive: true });

    const queued = await queuedEffects();
    const winner = racing.find((result) => result.switched);
    assert.ok(winner?.switched);
    assert.deepEqual(
      winner.effectIds,
      queued.map((row) => row.id),
      "only the winning switch hands rows to dispatch",
    );
    const completed = queued.filter(
      (row) =>
        row.type === "store.lifecycleAnalytics" &&
        row.payload.event === "stripe_account_migration_completed",
    );
    assert.equal(completed.length, 1);
    assert.equal(completed[0]?.payload.ownerUserId, OWNER);
    // Started moments ago, Stripe pays the new account out: codes only, no person.
    assert.deepEqual(completed[0]?.payload.properties, {
      feature: "stripe_account_migration",
      days_since_started: 0,
      payouts_enabled: true,
    });
    const emails = queued.filter((row) => row.type === "store.stripeAccountMigratedEmail");
    assert.deepEqual(
      emails.map((row) => row.payload),
      [{ payoutsEnabled: true }],
    );
  });

  test("the completed event counts the days the onboarding took, and payouts Stripe has not enabled yet", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    await louezDb.db
      .update(louezDb.storeStripeAccounts)
      .set({ createdAt: new Date(Date.now() - 3 * 86_400_000 - 3_600_000) })
      .where(eq(louezDb.storeStripeAccounts.stripeAccountId, accountId));
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: { ...status(true), payoutsEnabled: false },
    });
    const queued = await queuedEffects();
    assert.deepEqual(
      queued.find((row) => row.type === "store.lifecycleAnalytics")?.payload.properties,
      { feature: "stripe_account_migration", days_since_started: 3, payouts_enabled: false },
    );
    assert.deepEqual(
      queued.find((row) => row.type === "store.stripeAccountMigratedEmail")?.payload,
      { payoutsEnabled: false },
    );
  });

  test("no switch, nothing queued: charges not enabled, or an account the store is not onboarding", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(false),
    });
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId: "acct_scm_unknown",
      status: status(true),
    });
    assert.deepEqual(await queuedEffects(), []);
  });

  test("an account the store is not onboarding never switches", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    await connect.cancelConnectAccountMigration({ storeId: STORE, accountId });
    for (const candidate of [accountId, "acct_scm_unknown", OTHER_ACCOUNT]) {
      assert.deepEqual(
        await connect.completeConnectAccountMigration({
          storeId: STORE,
          accountId: candidate,
          status: status(true),
        }),
        { switched: false, reason: "not_onboarding" },
        candidate,
      );
    }
    assert.equal((await storeRow())?.stripeAccountId, EXPRESS);
  });

  test("giving up cancels the onboarding and leaves the active account as it is", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    assert.equal(
      await connect.cancelConnectAccountMigration({ storeId: STORE, accountId }),
      "canceled",
    );
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active", [accountId]: "canceled" });
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    });
    assert.equal(
      await connect.cancelConnectAccountMigration({ storeId: STORE, accountId }),
      "gone",
    );
  });

  test("giving up names its onboarding: one replaced since, or the store switched to, is never given up in its place", async () => {
    const { client } = fakeConnect();
    const first = await start(client);
    assert.equal(
      await connect.cancelConnectAccountMigration({ storeId: STORE, accountId: first.accountId }),
      "canceled",
    );
    const second = await start(client);
    assert.notEqual(second.accountId, first.accountId);

    // A page still showing the first onboarding gives up nothing: the second goes on.
    assert.equal(
      await connect.cancelConnectAccountMigration({ storeId: STORE, accountId: first.accountId }),
      "gone",
    );
    // Another store's account, or one Louez does not know, is not this store's onboarding.
    for (const accountId of [OTHER_ACCOUNT, "acct_scm_unknown"]) {
      assert.equal(
        await connect.cancelConnectAccountMigration({ storeId: STORE, accountId }),
        "gone",
      );
    }
    assert.equal((await accountRow(second.accountId))?.status, "onboarding");

    // The webhook switched to it just before the click: the switch stands, and says so.
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId: second.accountId,
      status: status(true),
    });
    assert.equal(
      await connect.cancelConnectAccountMigration({ storeId: STORE, accountId: second.accountId }),
      "switched",
    );
    assert.equal((await accountRow(second.accountId))?.status, "active");
    assert.equal((await storeRow())?.stripeAccountId, second.accountId);
    // The other store's onboarding of its own, if any, is never touched from this one.
    assert.deepEqual(await accountRows(OTHER_STORE), { [OTHER_ACCOUNT]: "active" });
  });

  test("the onboarding link comes back to the URLs of the account it opens", async () => {
    const { client, links } = fakeConnect();
    const { accountId } = await start(client);
    const resumed = await start(client);
    assert.equal(resumed.accountId, accountId);
    assert.deepEqual(links, [
      { account: accountId, ...returnUrlsAsStripe(accountId) },
      { account: accountId, ...returnUrlsAsStripe(accountId) },
    ]);
  });

  test("the migration state lists the active account, the onboarding and the accounts left", async () => {
    assert.deepEqual(await connect.getStoreStripeMigrationState({ storeId: STORE }), {
      active: { accountId: EXPRESS, activatedAt: null, deauthorizedAt: null },
      onboarding: null,
      legacyAccounts: [],
    });
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const pending = await connect.getStoreStripeMigrationState({ storeId: STORE });
    assert.equal(pending.onboarding?.accountId, accountId);
    assert.ok(pending.onboarding?.createdAt instanceof Date);

    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });
    const switched = await connect.getStoreStripeMigrationState({ storeId: STORE });
    assert.equal(switched.onboarding, null);
    assert.equal(switched.active?.accountId, accountId);
    assert.ok(switched.active?.activatedAt instanceof Date, "its switch dates it");
    assert.deepEqual(
      switched.legacyAccounts.map((account) => account.accountId),
      [EXPRESS],
    );
  });

  test("the migration state keeps its snapshot when the webhook commits after the active read", async (t) => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const before = await connect.getStoreStripeMigrationState({ storeId: STORE });
    const prepareQuery = MySql2Session.prototype.prepareQuery;
    let interleaved = false;
    const hook = t.mock.method(
      MySql2Session.prototype,
      "prepareQuery",
      function (
        this: MySql2Session<Record<string, never>, Record<string, never>>,
        ...args: Parameters<typeof prepareQuery>
      ) {
        const query = prepareQuery.apply(this, args);
        if (!interleaved && args[0].sql.includes("inner join `stores`")) {
          const execute = query.execute.bind(query);
          t.mock.method(query, "execute", async (...values: Parameters<typeof execute>) => {
            const rows = await execute(...values);
            // The first SELECT has fixed the snapshot. Commit the webhook on another
            // connection before the migration reader asks for legacy or onboarding rows.
            interleaved = true;
            hook.mock.restore();
            const completion = await connect.completeConnectAccountMigration({
              storeId: STORE,
              accountId,
              status: status(true),
            });
            assert.equal(completion.switched, true);
            return rows;
          });
        }
        return query;
      },
    );

    const during = await connect.getStoreStripeMigrationState({ storeId: STORE });
    assert.equal(interleaved, true, "the webhook committed between the reads");
    assert.deepEqual(during, before);
    const after = await connect.getStoreStripeMigrationState({ storeId: STORE });
    assert.equal(after.active?.accountId, accountId);
    assert.equal(after.onboarding, null);
    assert.deepEqual(
      after.legacyAccounts.map((account) => account.accountId),
      [EXPRESS],
    );
  });

  test("a store with no active account has none in its migration state", async () => {
    await connect.writeConnectColumns(STORE, {
      stripeAccountId: null,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
    assert.equal((await connect.getStoreStripeMigrationState({ storeId: STORE })).active, null);
  });

  test("closing the home's banner dates it for the store only", async () => {
    const now = new Date("2027-03-01T10:00:00.000Z");
    await connect.dismissStripeMigrationBanner({ storeId: STORE, now });
    const dismissedAt = async (id: string) => {
      const [row] = await louezDb.db
        .select({ at: louezDb.stores.stripeMigrationBannerDismissedAt })
        .from(louezDb.stores)
        .where(eq(louezDb.stores.id, id));
      return row?.at ?? null;
    };
    assert.equal((await dismissedAt(STORE))?.toISOString(), now.toISOString());
    assert.equal(await dismissedAt(OTHER_STORE), null);
  });

  test("disconnecting names the account on its payments and keeps it as one left", async () => {
    const booking = await reservation();
    const unnamed = await payment(booking, { stripeCheckoutSessionId: "cs_scm_1" });
    const cash = await payment(booking, { method: "check" });

    await connect.writeConnectColumns(STORE, {
      stripeAccountId: null,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });

    assert.deepEqual(await storeRow(), {
      stripeAccountId: null,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
    assert.deepEqual(await accountRows(), { [EXPRESS]: "legacy_refund_only" });
    assert.equal(await paymentAccount(unnamed), EXPRESS);
    assert.equal(await paymentAccount(cash), null);

    // Connected again later, to a new account: it is the active one, the first stays left.
    await connect.writeConnectColumns(STORE, { stripeAccountId: "acct_scm_new" });
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      acct_scm_new: "active",
    });
  });

  test("a payment its refund operations tie to an account the store left names that one; one they tie to several stays unnamed", async () => {
    const booking = await reservation();
    const refundOperation = (paymentId: string, accountId: string, refundPaymentId?: string) =>
      louezDb.db.insert(louezDb.paymentRefundOperations).values({
        id: nextId("op"),
        storeId: STORE,
        reservationId: booking,
        paymentId,
        stripeAccountId: accountId,
        stripeChargeId: `ch_${paymentId}`,
        amountMinor: 1000,
        currency: "EUR",
        refundType: "rental",
        reason: "requested_by_customer",
        status: refundPaymentId ? "succeeded" : "failed",
        refundPaymentId: refundPaymentId ?? null,
      });
    // Taken on an account the store had before EXPRESS, and refunded there.
    const proven = await payment(booking, { stripeChargeId: "ch_scm_proven" });
    const refund = await payment(booking, { amount: "-10.00", stripeRefundId: "re_scm_proven" });
    await refundOperation(proven, "acct_scm_before", refund);
    // Its refund operations name two accounts: which one took it is not known.
    const ambiguous = await payment(booking, { stripeChargeId: "ch_scm_ambiguous" });
    await refundOperation(ambiguous, "acct_scm_before");
    await refundOperation(ambiguous, "acct_scm_third");
    const plain = await payment(booking, { stripeChargeId: "ch_scm_plain" });

    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const result = await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });

    assert.equal(result.switched, true);
    assert.equal(await paymentAccount(proven), "acct_scm_before");
    assert.equal(await paymentAccount(refund), "acct_scm_before");
    assert.equal(await paymentAccount(ambiguous), null);
    assert.equal(await paymentAccount(plain), EXPRESS);
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      [accountId]: "active",
      acct_scm_before: "legacy_refund_only",
    });
  });

  test("disconnecting, or moving to another account, gives up the onboarding: Stripe's late word on it connects nothing", async () => {
    const moves: ReadonlyArray<readonly [to: string | null, leftActive: string | null]> = [
      [null, null],
      ["acct_scm_elsewhere", "acct_scm_elsewhere"],
    ];
    for (const [to, leftActive] of moves) {
      await louezDb.db.delete(louezDb.storeStripeAccounts);
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: EXPRESS, stripeChargesEnabled: true })
        .where(eq(louezDb.stores.id, STORE));
      await louezDb.db
        .insert(louezDb.storeStripeAccounts)
        .values({ id: nextId("ssa"), storeId: STORE, stripeAccountId: EXPRESS, status: "active" });
      const { client } = fakeConnect();
      const { accountId } = await start(client);

      await connect.writeConnectColumns(STORE, {
        stripeAccountId: to,
        stripeChargesEnabled: to !== null,
      });
      assert.deepEqual(
        await accountRows(),
        {
          [EXPRESS]: "legacy_refund_only",
          [accountId]: "canceled",
          ...(to && { [to]: "active" }),
        },
        String(to),
      );

      // Stripe enables the account's charges afterwards.
      assert.deepEqual(
        await connect.completeConnectAccountMigration({
          storeId: STORE,
          accountId,
          status: status(true),
        }),
        { switched: false, reason: "not_onboarding" },
      );
      assert.equal((await storeRow())?.stripeAccountId, leftActive);
      assert.equal((await accountRow(accountId))?.status, "canceled");
    }
  });

  test("an onboarding row of a store that holds no account never becomes its active one", async () => {
    await louezDb.db
      .update(louezDb.stores)
      .set({ stripeAccountId: null, stripeChargesEnabled: false })
      .where(eq(louezDb.stores.id, STORE));
    await louezDb.db.insert(louezDb.storeStripeAccounts).values({
      id: nextId("ssa"),
      storeId: STORE,
      stripeAccountId: "acct_scm_orphan",
      status: "onboarding",
    });
    assert.deepEqual(
      await connect.completeConnectAccountMigration({
        storeId: STORE,
        accountId: "acct_scm_orphan",
        status: status(true),
      }),
      { switched: false, reason: "not_onboarding" },
    );
    assert.equal((await storeRow())?.stripeAccountId, null);
    assert.equal((await accountRow("acct_scm_orphan"))?.status, "onboarding");
  });

  test("a store connected before the table keeps its old account as one left", async () => {
    await louezDb.db.delete(louezDb.storeStripeAccounts);
    await connect.writeConnectColumns(STORE, { stripeAccountId: "acct_scm_new" });
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      acct_scm_new: "active",
    });
  });

  test("stores of one merchant sharing an account each move, or disconnect, on their own", async () => {
    // The other store runs on the same Express account.
    await louezDb.db
      .update(louezDb.stores)
      .set({ stripeAccountId: EXPRESS })
      .where(eq(louezDb.stores.id, OTHER_STORE));
    await louezDb.db
      .update(louezDb.storeStripeAccounts)
      .set({ stripeAccountId: EXPRESS })
      .where(eq(louezDb.storeStripeAccounts.storeId, OTHER_STORE));
    const otherUnnamed = await payment(await reservation(OTHER_STORE), {
      stripePaymentIntentId: "pi_scm_shared",
    });
    assert.deepEqual(await connect.findConnectAccounts(EXPRESS), [
      { storeId: STORE, status: "active" },
      { storeId: OTHER_STORE, status: "active" },
    ]);

    // The first store moves to a Standard account; the other keeps the Express one.
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    const switched = await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });
    assert.equal(switched.switched, true);
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      [accountId]: "active",
    });
    assert.deepEqual(await accountRows(OTHER_STORE), { [EXPRESS]: "active" });
    assert.equal((await storeRow(OTHER_STORE))?.stripeAccountId, EXPRESS);
    assert.equal(await paymentAccount(otherUnnamed), null);
    assert.deepEqual(await connect.findConnectAccounts(EXPRESS), [
      { storeId: OTHER_STORE, status: "active" },
      { storeId: STORE, status: "legacy_refund_only" },
    ]);

    // The other store disconnects it: its own payments keep it, its own row leaves it.
    await connect.writeConnectColumns(OTHER_STORE, {
      stripeAccountId: null,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
    assert.deepEqual(await accountRows(OTHER_STORE), { [EXPRESS]: "legacy_refund_only" });
    assert.equal(await paymentAccount(otherUnnamed), EXPRESS);

    // Stripe says the platform lost it: each store dates it, neither one's account changes.
    assert.deepEqual(await connect.recordConnectAccountDeauthorized(EXPRESS), [
      { storeId: STORE, status: "legacy_refund_only" },
      { storeId: OTHER_STORE, status: "legacy_refund_only" },
    ]);
    assert.ok((await accountRow(EXPRESS, STORE))?.deauthorizedAt instanceof Date);
    assert.ok((await accountRow(EXPRESS, OTHER_STORE))?.deauthorizedAt instanceof Date);
    assert.deepEqual(await storeRow(), {
      stripeAccountId: accountId,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    });
  });

  test("what Stripe says of an account the store left is not written on the store", async () => {
    await louezDb.db
      .update(louezDb.stores)
      .set({ stripeAccountId: "acct_scm_now" })
      .where(eq(louezDb.stores.id, STORE));
    assert.deepEqual(
      await connect.writeActiveAccountColumns(STORE, EXPRESS, {
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      }),
      { written: false },
    );
    // A status sync of it is refused: what Stripe says of it is not the store's.
    const { client, accounts } = fakeConnect();
    accounts.set(EXPRESS, { type: "express", country: "FR", charges_enabled: false });
    await assert.rejects(
      connect.syncConnectStatus({ client, storeId: STORE, accountId: EXPRESS }),
      refusedWith("NO_STRIPE_ACCOUNT"),
    );
    assert.equal((await storeRow())?.stripeChargesEnabled, true);
  });

  test("who may see an account whole: a member who manages every store on it, never of one only", async () => {
    const { db } = louezDb;
    const MANAGER = "scm_manager_a";
    // The store moves to its own account; the other store takes its payments on the
    // account the store left.
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });
    await connect.writeConnectColumns(OTHER_STORE, { stripeAccountId: EXPRESS });
    await db.insert(louezDb.users).values({ id: MANAGER, email: "manager@scm.test" });
    await db
      .insert(louezDb.storeMembers)
      .values({ storeId: STORE, userId: MANAGER, role: "owner" });
    const access = (userId: string | null, storeId = STORE, account = EXPRESS) =>
      connect.getConnectAccountAccess({
        storeId,
        accountId: account,
        viewer: userId ? { userId, platformAdmin: false } : null,
      });
    try {
      // The store's manager only: the other store's money is on that account.
      assert.equal(await access(MANAGER), "shared");
      assert.equal(await access(null), "shared", "nobody signed in manages nothing");
      // A member of the other store who may not manage its settings: still not theirs.
      await db
        .insert(louezDb.storeMembers)
        .values({ storeId: OTHER_STORE, userId: MANAGER, role: "member" });
      assert.equal(await access(MANAGER), "shared");
      // Managing both stores: the whole account.
      await db
        .update(louezDb.storeMembers)
        .set({ role: "owner" })
        .where(
          and(
            eq(louezDb.storeMembers.storeId, OTHER_STORE),
            eq(louezDb.storeMembers.userId, MANAGER),
          ),
        );
      assert.equal(await access(MANAGER), "full");
      // An account no other store has: the store's own, whoever may manage it.
      assert.equal(await access(OWNER, STORE, accountId), "full");
      // From the other store, which still takes its payments on it: the store that left it
      // has its money there too, so the same rule holds for the active account.
      assert.equal(await access(MANAGER, OTHER_STORE), "full");
      await db
        .update(louezDb.storeMembers)
        .set({ role: "member" })
        .where(
          and(eq(louezDb.storeMembers.storeId, STORE), eq(louezDb.storeMembers.userId, MANAGER)),
        );
      assert.equal(await access(MANAGER, OTHER_STORE), "shared");
      // A member of the store without its settings, owner of the other: not from the store
      // either, whose settings they do not manage.
      assert.equal(await access(MANAGER), "shared");
    } finally {
      await db.delete(louezDb.storeMembers).where(eq(louezDb.storeMembers.userId, MANAGER));
      await db.delete(louezDb.users).where(eq(louezDb.users.id, MANAGER));
    }
  });

  test("platform staff: every linked store but a demo one, unless their own role there says less", async () => {
    const { db } = louezDb;
    const STAFF = "scm_staff_user";
    const DEMO_STORE = "scm_demo_store_00001";
    const previous = process.env.PLATFORM_ADMIN_EMAILS;
    process.env.PLATFORM_ADMIN_EMAILS = "staff@scm.test";
    // The other store takes its payments on the store's account.
    await connect.writeConnectColumns(OTHER_STORE, { stripeAccountId: EXPRESS });
    await db.insert(louezDb.users).values({ id: STAFF, email: "Staff@SCM.test" });
    const staff = { userId: STAFF, platformAdmin: true };
    const access = (storeId = STORE, viewer = staff) =>
      connect.getConnectAccountAccess({ storeId, accountId: EXPRESS, viewer });
    try {
      assert.equal(
        await platformStaff.isPlatformStaffAccount(STAFF),
        true,
        "by the e-mail of their account",
      );
      assert.equal(await platformStaff.isPlatformStaffAccount(OWNER), false);
      // (a) No membership anywhere: platform_admin on both stores, the whole account.
      assert.equal(await access(), "full");
      assert.equal(await access(OTHER_STORE), "full");
      // (b) Their own role on a linked store, without manage_settings, is what counts, the
      // store asked from included.
      await db
        .insert(louezDb.storeMembers)
        .values({ storeId: OTHER_STORE, userId: STAFF, role: "member" });
      assert.equal(await access(), "shared");
      assert.equal(await access(OTHER_STORE), "shared");
      await db.delete(louezDb.storeMembers).where(eq(louezDb.storeMembers.userId, STAFF));
      // (c) A demo store is never platform staff's, even as its owner: one sharing the
      // account keeps it shared.
      await db.insert(louezDb.stores).values({
        id: DEMO_STORE,
        userId: OWNER,
        name: "Demo store",
        slug: "scm-demo",
        demoVertical: "bikes",
        stripeAccountId: EXPRESS,
      });
      assert.equal(await access(), "shared");
      await db
        .insert(louezDb.storeMembers)
        .values({ storeId: DEMO_STORE, userId: STAFF, role: "owner" });
      assert.equal(await access(), "shared");
      // Anyone else manages a store, demo or not, by their own role there.
      await db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: STAFF, role: "owner" },
        { storeId: OTHER_STORE, userId: STAFF, role: "owner" },
      ]);
      assert.equal(await access(STORE, { userId: STAFF, platformAdmin: false }), "full");
      await db
        .delete(louezDb.storeMembers)
        .where(
          and(eq(louezDb.storeMembers.storeId, DEMO_STORE), eq(louezDb.storeMembers.userId, STAFF)),
        );
      assert.equal(await access(STORE, { userId: STAFF, platformAdmin: false }), "shared");
    } finally {
      if (previous === undefined) delete process.env.PLATFORM_ADMIN_EMAILS;
      else process.env.PLATFORM_ADMIN_EMAILS = previous;
      await db.delete(louezDb.storeMembers).where(eq(louezDb.storeMembers.userId, STAFF));
      await db.delete(louezDb.stores).where(eq(louezDb.stores.id, DEMO_STORE));
      await db.delete(louezDb.users).where(eq(louezDb.users.id, STAFF));
    }
  });

  test("a store that only gave up onboarding an account has nothing there to guard", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    assert.equal(
      await connect.cancelConnectAccountMigration({ storeId: STORE, accountId }),
      "canceled",
    );
    // Another store now holds the account the store gave up onboarding.
    await connect.writeConnectColumns(OTHER_STORE, { stripeAccountId: accountId });
    assert.equal(
      await connect.getConnectAccountAccess({ storeId: OTHER_STORE, accountId, viewer: null }),
      "full",
    );
    const linkedStores = [
      { storeId: "a", status: "active" },
      { storeId: "b", status: "canceled" },
      { storeId: "c", status: "legacy_refund_only" },
    ] as const;
    const accessWith = (managed: string[]) =>
      connect.connectAccountAccessOf({
        storeId: "a",
        linkedStores,
        managedStoreIds: new Set(managed),
      });
    assert.equal(accessWith(["a"]), "shared", "a store that left it keeps its money there");
    assert.equal(accessWith(["c"]), "shared", "the store asked from counts too, once shared");
    assert.equal(accessWith(["a", "c"]), "full");
    // Not shared: the store's own, whatever its viewer manages.
    assert.equal(
      connect.connectAccountAccessOf({
        storeId: "a",
        linkedStores: linkedStores.slice(0, 2),
        managedStoreIds: new Set(),
      }),
      "full",
    );
  });

  test("the database's exposure of an account left: money, refunds, holds and disputes", async () => {
    const exposure = () =>
      connect.getLegacyAccountDbExposure({ storeId: STORE, accountId: EXPRESS });
    const none = {
      refundablePayments: false,
      openRefunds: false,
      activeDepositHolds: false,
      openDisputes: false,
      exposed: false,
    };
    const booking = await reservation();
    // Nothing that ties the store to the account: refunded in full, released, a hand payment,
    // and money on another account.
    await payment(booking, { stripeAccountId: EXPRESS, amount: "0.00", stripeChargeId: "ch_1" });
    await payment(booking, {
      stripeAccountId: EXPRESS,
      type: "deposit_hold",
      status: "cancelled",
      stripePaymentIntentId: "pi_hold_released",
    });
    await payment(booking, {
      stripeAccountId: EXPRESS,
      amount: "20.00",
      stripeRefundId: "re_1",
      refundOfPaymentId: "pay_x",
    });
    await payment(booking, { method: "cash" });
    await payment(booking, { stripeAccountId: "acct_scm_now", stripeChargeId: "ch_now" });
    assert.deepEqual(await exposure(), none);

    const charge = await payment(booking, { stripeAccountId: EXPRESS, stripeChargeId: "ch_2" });
    assert.deepEqual(await exposure(), { ...none, refundablePayments: true, exposed: true });
    await louezDb.db
      .update(louezDb.payments)
      .set({ amount: "0.00" })
      .where(eq(louezDb.payments.id, charge));

    await payment(booking, {
      stripeAccountId: EXPRESS,
      type: "deposit_hold",
      status: "authorized",
      stripePaymentIntentId: "pi_hold_live",
    });
    assert.deepEqual(await exposure(), { ...none, activeDepositHolds: true, exposed: true });
    await louezDb.db.delete(louezDb.payments).where(eq(louezDb.payments.type, "deposit_hold"));

    await louezDb.db.insert(louezDb.paymentDisputes).values({
      id: "dp_scm_1",
      paymentId: charge,
      reservationId: booking,
      amountMinor: 8000,
      currency: "EUR",
      status: "open",
      stripeStatus: "needs_response",
    });
    assert.deepEqual(await exposure(), { ...none, openDisputes: true, exposed: true });
    await louezDb.db
      .update(louezDb.paymentDisputes)
      .set({ status: "won", stripeStatus: "won" })
      .where(eq(louezDb.paymentDisputes.id, "dp_scm_1"));
    assert.deepEqual(await exposure(), none);

    await louezDb.db.insert(louezDb.paymentRefundOperations).values({
      id: nextId("op"),
      storeId: STORE,
      reservationId: booking,
      paymentId: charge,
      stripeAccountId: EXPRESS,
      stripeChargeId: "ch_2",
      amountMinor: 1000,
      currency: "EUR",
      refundType: "rental",
      reason: "requested_by_customer",
      status: "unresolved",
    });
    assert.deepEqual(await exposure(), { ...none, openRefunds: true, exposed: true });
    // Another store's view of the account sees none of it.
    assert.deepEqual(
      await connect.getLegacyAccountDbExposure({ storeId: OTHER_STORE, accountId: EXPRESS }),
      none,
    );
  });

  test("an account Louez knows, by what it is to its store", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);
    assert.deepEqual(await connect.findConnectAccounts(EXPRESS), [
      { storeId: STORE, status: "active" },
    ]);
    assert.deepEqual(await connect.findConnectAccounts(accountId), [
      { storeId: STORE, status: "onboarding" },
    ]);
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId,
      status: status(true),
    });
    assert.deepEqual(await connect.findConnectAccounts(EXPRESS), [
      { storeId: STORE, status: "legacy_refund_only" },
    ]);
    assert.deepEqual(await connect.findConnectAccounts("acct_scm_unknown"), []);
  });

  test("deauthorized: an onboarding is given up and an account left is dated, the active one untouched", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);

    assert.deepEqual(await connect.recordConnectAccountDeauthorized(accountId), [
      { storeId: STORE, status: "onboarding" },
    ]);
    assert.equal((await accountRow(accountId))?.status, "canceled");
    assert.ok((await accountRow(accountId))?.deauthorizedAt instanceof Date);
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    });

    // Switched to another account, the Express one left: its deauthorization stops nothing.
    const next = await start(client);
    await connect.completeConnectAccountMigration({
      storeId: STORE,
      accountId: next.accountId,
      status: status(true),
    });
    assert.deepEqual(await connect.recordConnectAccountDeauthorized(EXPRESS), [
      { storeId: STORE, status: "legacy_refund_only" },
    ]);
    assert.equal((await accountRow(EXPRESS))?.status, "legacy_refund_only");
    assert.ok((await accountRow(EXPRESS))?.deauthorizedAt instanceof Date);
    assert.deepEqual(await storeRow(), {
      stripeAccountId: next.accountId,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    });

    // The active account: the store stops taking charges, and keeps the account named.
    assert.deepEqual(await connect.recordConnectAccountDeauthorized(next.accountId), [
      { storeId: STORE, status: "active" },
    ]);
    assert.deepEqual(await storeRow(), {
      stripeAccountId: next.accountId,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
    assert.ok((await accountRow(next.accountId))?.deauthorizedAt instanceof Date);
    assert.deepEqual(await connect.recordConnectAccountDeauthorized("acct_scm_unknown"), []);
  });

  test("an account Stripe deauthorized: what Stripe said of it before is never written, its row made when it had none", async () => {
    await louezDb.db.delete(louezDb.storeStripeAccounts);
    assert.deepEqual(await connect.recordConnectAccountDeauthorized(EXPRESS), [
      { storeId: STORE, status: "active" },
    ]);
    const row = await accountRow(EXPRESS);
    assert.equal(row?.status, "active");
    assert.ok(row?.deauthorizedAt instanceof Date);

    // An account.updated sent before the deauthorization, delivered after it.
    assert.deepEqual(
      await connect.writeActiveAccountColumns(STORE, EXPRESS, {
        stripeChargesEnabled: true,
        stripeOnboardingComplete: true,
      }),
      { written: false },
    );
    // A status sync, should Stripe still answer for it: refused, nothing written.
    const { client } = fakeConnect();
    await assert.rejects(
      connect.syncConnectStatus({ client, storeId: STORE, accountId: EXPRESS }),
      refusedWith("NO_STRIPE_ACCOUNT"),
    );
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
  });

  test("an account other stores share: its onboarding only for who manages every one of them, and no other account in its place", async () => {
    const { db } = louezDb;
    const MANAGER = "scm_manager_b";
    // The store still onboards its account, which the other store holds too.
    await connect.writeConnectColumns(OTHER_STORE, { stripeAccountId: EXPRESS });
    await db.insert(louezDb.users).values({ id: MANAGER, email: "manager-b@scm.test" });
    await db
      .insert(louezDb.storeMembers)
      .values({ storeId: STORE, userId: MANAGER, role: "owner" });
    const { client, created, links } = fakeConnect();
    const onboard = (viewer: { userId: string; platformAdmin: boolean } | null) =>
      connect.startConnectOnboarding({
        client,
        store: store({ stripeChargesEnabled: false }),
        urls: createTestUrls(),
        viewer,
        returnUrl: "https://app.louez.test/return",
        refreshUrl: "https://app.louez.test/refresh",
      });
    try {
      for (const viewer of [{ userId: MANAGER, platformAdmin: false }, null]) {
        await assert.rejects(onboard(viewer), refusedWith("PERMISSION_DENIED"));
      }
      // Whether the account takes charges or not: never told it is connected either.
      await assert.rejects(
        connect.startConnectOnboarding({
          client,
          store: store({ stripeChargesEnabled: true }),
          urls: createTestUrls(),
          viewer: { userId: MANAGER, platformAdmin: false },
          returnUrl: "https://app.louez.test/return",
          refreshUrl: "https://app.louez.test/refresh",
        }),
        refusedWith("PERMISSION_DENIED"),
      );
      assert.equal(created.length, 0, "no account opened in its place");
      assert.equal(links.length, 0, "no link to the shared account");
      assert.equal((await storeRow())?.stripeAccountId, EXPRESS);

      // Managing the other store too: the onboarding of the account they share.
      await db
        .insert(louezDb.storeMembers)
        .values({ storeId: OTHER_STORE, userId: MANAGER, role: "owner" });
      const onboarding = await onboard({ userId: MANAGER, platformAdmin: false });
      assert.equal(onboarding.accountId, EXPRESS);
      assert.deepEqual(
        links.map((link) => link.account),
        [EXPRESS],
      );
    } finally {
      await db.delete(louezDb.storeMembers).where(eq(louezDb.storeMembers.userId, MANAGER));
      await db.delete(louezDb.users).where(eq(louezDb.users.id, MANAGER));
    }
  });

  test("an account Stripe deauthorized is replaced by a new onboarding; one connected again is reached again", async () => {
    await connect.recordConnectAccountDeauthorized(EXPRESS);
    const { client, created } = fakeConnect();
    const onboarding = await connect.startConnectOnboarding({
      client,
      store: store({ stripeChargesEnabled: false }),
      urls: createTestUrls(),
      viewer: null,
      returnUrl: "https://app.louez.test/return",
      refreshUrl: "https://app.louez.test/refresh",
    });
    assert.equal(created.length, 1);
    assert.notEqual(onboarding.accountId, EXPRESS);
    assert.deepEqual(await accountRows(), {
      [EXPRESS]: "legacy_refund_only",
      [onboarding.accountId]: "active",
    });
    assert.deepEqual(
      await connect.writeActiveAccountColumns(STORE, onboarding.accountId, {
        stripeChargesEnabled: true,
        stripeOnboardingComplete: true,
      }),
      { written: true, effectIds: [] },
    );
    assert.equal((await storeRow())?.stripeChargesEnabled, true);

    // Connected again to the account Stripe had deauthorized: the platform reaches it.
    await connect.writeConnectColumns(STORE, { stripeAccountId: EXPRESS });
    assert.equal((await accountRow(EXPRESS))?.deauthorizedAt, null);
    assert.deepEqual(
      await connect.writeActiveAccountColumns(STORE, EXPRESS, { stripeChargesEnabled: true }),
      { written: true, effectIds: [] },
    );
  });

  test("the active account Stripe deauthorized, connected again as it is: reached again, its status written", async () => {
    await connect.recordConnectAccountDeauthorized(EXPRESS);
    assert.equal((await accountRow(EXPRESS))?.status, "active");

    await connect.writeConnectColumns(STORE, { stripeAccountId: EXPRESS });

    const row = await accountRow(EXPRESS);
    assert.equal(row?.status, "active");
    assert.equal(row?.deauthorizedAt, null);
    assert.ok(row?.activatedAt instanceof Date);
    assert.deepEqual(
      await connect.writeActiveAccountColumns(STORE, EXPRESS, { stripeOnboardingComplete: true }),
      { written: true, effectIds: [] },
    );
    const { client } = fakeConnect();
    assert.equal(
      (await connect.syncConnectStatus({ client, storeId: STORE, accountId: EXPRESS }))
        .chargesEnabled,
      true,
    );
    // As Stripe states it: charges enabled, its details not submitted.
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: false,
    });
  });

  test("an account Stripe deauthorized before the move starts: nothing opens, and no onboarding switches", async () => {
    await connect.recordConnectAccountDeauthorized(EXPRESS);
    const state = await connect.getStoreStripeMigrationState({ storeId: STORE });
    assert.equal(state.active?.accountId, EXPRESS);
    assert.ok(state.active?.deauthorizedAt instanceof Date, "the migration state dates it");
    const { client, created } = fakeConnect();
    await assert.rejects(
      start(client, { stripeChargesEnabled: false }),
      refusedWith("NO_STRIPE_ACCOUNT"),
    );
    assert.equal(created.length, 0);
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active" });

    // An onboarding row the store kept from before is never made active from it.
    await louezDb.db.insert(louezDb.storeStripeAccounts).values({
      id: nextId("ssa"),
      storeId: STORE,
      stripeAccountId: "acct_scm_kept",
      status: "onboarding",
    });
    assert.deepEqual(
      await connect.completeConnectAccountMigration({
        storeId: STORE,
        accountId: "acct_scm_kept",
        status: status(true),
      }),
      { switched: false, reason: "not_onboarding" },
    );
    assert.equal((await storeRow())?.stripeAccountId, EXPRESS);
  });

  test("an account Stripe deauthorizes while Stripe opens the new one: no onboarding is recorded, and the new account switches nothing", async () => {
    const { client, created } = fakeConnect();
    const create = client.accounts.create;
    client.accounts.create = async (params) => {
      const opened = await create(params);
      await connect.recordConnectAccountDeauthorized(EXPRESS);
      return opened;
    };

    await assert.rejects(start(client), refusedWith("NO_STRIPE_ACCOUNT"));
    assert.equal(created.length, 1);
    const opened = "acct_scm_standard_1";
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active" });
    // The webhook knows nothing of it: its events are ignored.
    assert.deepEqual(await connect.findConnectAccounts(opened), []);
    assert.deepEqual(
      await connect.completeConnectAccountMigration({
        storeId: STORE,
        accountId: opened,
        status: status(true),
      }),
      { switched: false, reason: "not_onboarding" },
    );
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
  });

  test("the active account deauthorized during an onboarding: the onboarding is given up, and Stripe's late word on it connects nothing", async () => {
    const { client } = fakeConnect();
    const { accountId } = await start(client);

    assert.deepEqual(await connect.recordConnectAccountDeauthorized(EXPRESS), [
      { storeId: STORE, status: "active" },
    ]);
    assert.deepEqual(await accountRows(), { [EXPRESS]: "active", [accountId]: "canceled" });
    assert.ok((await accountRow(EXPRESS))?.deauthorizedAt instanceof Date);

    // Stripe enables the new account's charges afterwards.
    assert.deepEqual(
      await connect.completeConnectAccountMigration({
        storeId: STORE,
        accountId,
        status: status(true),
      }),
      { switched: false, reason: "not_onboarding" },
    );
    assert.deepEqual(await storeRow(), {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: false,
      stripeOnboardingComplete: false,
    });
    assert.equal((await accountRow(accountId))?.status, "canceled");
  });
});
