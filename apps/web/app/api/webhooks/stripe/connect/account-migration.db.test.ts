import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, beforeEach, describe, test } from "node:test";

import { eq } from "drizzle-orm";
import type { Connection } from "mysql2/promise";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The Connect webhook's account events for a store moving from an Express account to a
// Standard one, its POST run whole. The Standard account being onboarded becomes the
// store's active account once Stripe enables its charges, in one transaction; before
// that, and for the account the store left or gave up, nothing of the store changes.
// Each of the store's accounts is known to the webhook: its events are acted on, for
// every store sharing an account. An extension paid on the account the store left is
// completed there. The signature check, the deployment's keys, the log, the senders,
// the platform's fees, the extension's completion and Stripe are replaced.

const directory = mkdtempSync(join(tmpdir(), "louez-account-migration-"));
const stubsPath = join(directory, "stubs.cjs");
writeFileSync(stubsPath, "module.exports = globalThis.__louezAccountMigrationStubs;");
after(() => rmSync(directory, { recursive: true }));

/** What each module of the webhook has replaced, by the module that imports it. */
const STUBBED: Record<string, ReadonlySet<string>> = {
  "/api/webhooks/stripe/connect/route.ts": new Set([
    "next/headers",
    "@/env",
    "@/lib/stripe/client",
    "@/lib/evlog",
    "@/lib/api/effects",
    "@/lib/product-analytics/stripe-account-migration",
    "@/lib/billing/reservation-effects",
    "@/lib/discord/platform-notifications",
    "@/lib/reservations/deposit-hold-live",
    "@/lib/reservations/extension-service",
    "@/lib/pay-as-you-go",
    "@louez/api/services/handoffs",
  ]),
  "/api/webhooks/stripe/connect/connected-account.ts": new Set([
    "@/lib/evlog",
    "@/lib/billing-sync/alerts",
  ]),
  "/api/webhooks/stripe/connect/deposit-events.ts": new Set(["@/lib/evlog"]),
  "/api/webhooks/stripe/connect/charge-refund.ts": new Set(["@/lib/evlog", "@/lib/stripe/client"]),
  "/api/webhooks/stripe/connect/charge-dispute.ts": new Set(["@/lib/evlog"]),
  "/api/webhooks/stripe/connect/fee-reversal.ts": new Set(["@/lib/stripe/client"]),
};

/** Each account as Stripe holds it now, which the webhook reads again before a switch. */
const accountsAtStripe = new Map<string, Record<string, unknown>>();

type Call = [name: string, ...args: unknown[]];
const calls: Call[] = [];
const record =
  (name: string) =>
  (...args: unknown[]) => {
    calls.push([name, ...structuredClone(args)]);
  };

const stubs = {
  headers: async () => new Headers({ "stripe-signature": "t=1,v1=test" }),
  env: { STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_test", STRIPE_SECRET_KEY: "sk_test_migration" },
  stripe: {
    // The signature is not checked: the body is the event.
    webhooks: { constructEvent: (body: string) => JSON.parse(body) },
    accounts: {
      retrieve: async (id: string) => {
        calls.push(["stripe.accounts.retrieve", id]);
        const account = accountsAtStripe.get(id);
        if (!account) throw new Error("Stripe did not answer");
        return account;
      },
    },
    paymentIntents: {
      // The account it is read on, and the PaymentIntent of a paid card.
      retrieve: async (
        id: string,
        _params: unknown,
        options: { stripeAccount?: string } | undefined,
      ) => {
        calls.push(["stripe.paymentIntents.retrieve", id, options?.stripeAccount]);
        return {
          id,
          customer: null,
          payment_method: null,
          application_fee_amount: 0,
          metadata: {},
          latest_charge: { id: `ch_${id}`, created: 1_800_000_000, application_fee: null },
        };
      },
    },
  },
  // The extension's completion, on the account the webhook hands it.
  completeExtensionPayment: async (session: { id: string }, accountId: string | undefined) => {
    calls.push(["completeExtensionPayment", session.id, accountId]);
    return "confirmed";
  },
  // A store on a subscription, whose payment carries no platform fee.
  getStoreBilling: async () => ({ billingMode: "subscription" }),
  parseFeeMetadata: () => ({ reservationFeeCents: 0, marketplaceFeeCents: 0, hasBreakdown: false }),
  recordReservationFee: record("recordReservationFee"),
  recordMarketplaceFee: record("recordMarketplaceFee"),
  log: {
    error: record("log.error"),
    warn: record("log.warn"),
    info: record("log.info"),
    debug: record("log.debug"),
  },
  dispatchApiEffects: record("dispatchApiEffects"),
  captureStripeAccountMigrationSwitchFailed: async (input: { storeId: string; error: unknown }) => {
    calls.push(["captureStripeAccountMigrationSwitchFailed", input.storeId]);
  },
  runReservationEffects: record("runReservationEffects"),
  notifyStripeConnected: async (...args: unknown[]) => record("notifyStripeConnected")(...args),
  // The handoff an agent gave the user for Stripe's form.
  completeActiveHandoff: async (...args: unknown[]) => record("completeActiveHandoff")(...args),
  createBillingAlerts: () => ({ alert: record("alerts.alert") }),
  depositHoldDeps: null as unknown,
};
Reflect.set(globalThis, "__louezAccountMigrationStubs", stubs);

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier === "server-only" || specifier === "@/lib/storage/files") {
      return { url: "node:module", shortCircuit: true };
    }
    const parent = context.parentURL ? decodeURIComponent(context.parentURL) : "";
    for (const [module, replaced] of Object.entries(STUBBED)) {
      if (parent.endsWith(module) && replaced.has(specifier)) {
        return { url: pathToFileURL(stubsPath).href, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
});

const STORE = "store_acct_migration";
const OTHER_STORE = "store_acct_migr_other";
const EXPRESS = "acct_migration_express";
const STANDARD = "acct_migration_standard";
const GIVEN_UP = "acct_migration_given_up";
const OTHER_ACCOUNT = "acct_migration_other";
const PAID_ONLY = "acct_migration_paid_only";

describe(
  "Connect account events of a store moving accounts (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let raw: Connection;
    let louezDb: typeof import("@louez/db");
    let route: typeof import("./route");
    let accounts: typeof import("@/lib/stripe/connected-accounts");
    let counter = 0;
    const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(12, "0")}`;

    before(async () => {
      database = await createTestDatabase("account_migration");
      louezDb = await import("@louez/db");
      stubs.depositHoldDeps = { database: louezDb.db, stripe: {}, dispatchEffects: () => {} };
      route = await import("./route");
      accounts = await import("@/lib/stripe/connected-accounts");
      raw = await database.connect();
    });

    after(async () => {
      await raw?.end();
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      calls.length = 0;
      accountsAtStripe.clear();
      const { db } = louezDb;
      await raw.query("DROP TRIGGER IF EXISTS test_refuse_switch");
      await db.delete(louezDb.payments);
      await db.delete(louezDb.reservationActivity);
      await db.delete(louezDb.reservations);
      await db.delete(louezDb.apiEffects);
      await db.delete(louezDb.stores);
      await db.insert(louezDb.stores).values([
        {
          id: STORE,
          userId: "owner",
          name: "Moving store",
          slug: "acct-migration",
          stripeAccountId: EXPRESS,
          stripeChargesEnabled: true,
          stripeOnboardingComplete: true,
          stripeConnectCompletedAt: new Date("2026-01-01T00:00:00Z"),
        },
        {
          id: OTHER_STORE,
          userId: "other",
          name: "Other store",
          slug: "acct-migration-other",
          stripeAccountId: OTHER_ACCOUNT,
          stripeChargesEnabled: true,
        },
      ]);
      await db.insert(louezDb.storeStripeAccounts).values([
        { id: nextId("ssa"), storeId: STORE, stripeAccountId: EXPRESS, status: "active" },
        { id: nextId("ssa"), storeId: STORE, stripeAccountId: STANDARD, status: "onboarding" },
        { id: nextId("ssa"), storeId: STORE, stripeAccountId: GIVEN_UP, status: "canceled" },
        {
          id: nextId("ssa"),
          storeId: OTHER_STORE,
          stripeAccountId: OTHER_ACCOUNT,
          status: "active",
        },
      ]);
    });

    const post = async (event: Record<string, unknown>) => {
      const response = await route.POST(
        new Request("https://louez.test/api/webhooks/stripe/connect", {
          method: "POST",
          body: JSON.stringify({ id: nextId("evt"), livemode: false, ...event }),
        }),
      );
      return response.status;
    };

    const accountObject = (account: string, chargesEnabled: boolean) => ({
      id: account,
      object: "account",
      type: account === EXPRESS ? "express" : "standard",
      charges_enabled: chargesEnabled,
      payouts_enabled: chargesEnabled,
      details_submitted: true,
    });

    /** Stripe's event on the account; Stripe holds it as `chargesEnabledNow` when read again. */
    const accountUpdated = (
      account: string,
      chargesEnabled: boolean,
      chargesEnabledNow = chargesEnabled,
    ) => {
      accountsAtStripe.set(account, accountObject(account, chargesEnabledNow));
      return post({
        type: "account.updated",
        account,
        data: { object: accountObject(account, chargesEnabled) },
      });
    };

    const deauthorized = (account: string) =>
      post({
        type: "account.application.deauthorized",
        account,
        data: { object: { id: "ca_migration", object: "application" } },
      });

    const storeRow = async () => {
      const [row] = await louezDb.db
        .select({
          stripeAccountId: louezDb.stores.stripeAccountId,
          stripeChargesEnabled: louezDb.stores.stripeChargesEnabled,
          stripeOnboardingComplete: louezDb.stores.stripeOnboardingComplete,
        })
        .from(louezDb.stores)
        .where(eq(louezDb.stores.id, STORE));
      return row;
    };

    const accountRows = async () =>
      Object.fromEntries(
        (
          await louezDb.db
            .select({
              accountId: louezDb.storeStripeAccounts.stripeAccountId,
              status: louezDb.storeStripeAccounts.status,
              deauthorized: louezDb.storeStripeAccounts.deauthorizedAt,
            })
            .from(louezDb.storeStripeAccounts)
            .where(eq(louezDb.storeStripeAccounts.storeId, STORE))
        ).map((row) => [row.accountId, `${row.status}${row.deauthorized ? " deauthorized" : ""}`]),
      );

    const untouched = {
      stripeAccountId: EXPRESS,
      stripeChargesEnabled: true,
      stripeOnboardingComplete: true,
    };

    async function unnamedStripePayment() {
      const reservationId = nextId("res");
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: STORE,
        customerId: "customer",
        number: reservationId,
        status: "confirmed",
        startDate: new Date("2027-02-01T09:00:00Z"),
        endDate: new Date("2027-02-03T09:00:00Z"),
        subtotalAmount: "80.00",
        depositAmount: "0.00",
        totalAmount: "80.00",
        currency: "EUR",
      });
      const id = nextId("pay");
      await louezDb.db.insert(louezDb.payments).values({
        id,
        reservationId,
        amount: "80.00",
        type: "rental",
        method: "stripe",
        status: "completed",
        stripePaymentIntentId: nextId("pi"),
        currency: "EUR",
      });
      return { id, reservationId };
    }

    test("the onboarding account, charges not enabled: nothing changes, the Express account keeps charging", async () => {
      assert.equal(await accountUpdated(STANDARD, false), 200);
      assert.deepEqual(await storeRow(), untouched);
      assert.equal((await accountRows())[STANDARD], "onboarding");
      assert.ok(
        calls.some(
          ([name, entry]) =>
            name === "log.info" && JSON.stringify(entry).includes("migration_charges_not_enabled"),
        ),
      );
    });

    test("the onboarding account, charges enabled: it becomes the store's active account, once", async () => {
      const payment = await unnamedStripePayment();
      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: STANDARD,
        stripeChargesEnabled: true,
        stripeOnboardingComplete: true,
      });
      assert.deepEqual(await accountRows(), {
        [EXPRESS]: "legacy_refund_only",
        [STANDARD]: "active",
        [GIVEN_UP]: "canceled",
      });
      const [named] = await louezDb.db
        .select({ accountId: louezDb.payments.stripeAccountId })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.id, payment.id));
      assert.equal(named?.accountId, EXPRESS);

      // The switch's rows are sent: the completed event on the owner, and the owner's e-mail.
      const queued = await louezDb.db
        .select({ id: louezDb.apiEffects.id, type: louezDb.apiEffects.type })
        .from(louezDb.apiEffects)
        .where(eq(louezDb.apiEffects.storeId, STORE));
      const switchRows = queued.filter(
        (row) =>
          row.type === "store.stripeAccountMigratedEmail" ||
          row.type === "store.lifecycleAnalytics",
      );
      assert.deepEqual(switchRows.map((row) => row.type).sort(), [
        "store.lifecycleAnalytics",
        "store.stripeAccountMigratedEmail",
      ]);
      const dispatched = calls
        .filter(([name]) => name === "dispatchApiEffects")
        .flatMap(([, ids]) => ids as string[]);
      for (const row of switchRows) assert.ok(dispatched.includes(row.id), row.type);

      // Redelivered: the account is the active one, and is updated as such; nothing more is queued.
      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.equal((await storeRow())?.stripeAccountId, STANDARD);
      const after = await louezDb.db
        .select({ type: louezDb.apiEffects.type })
        .from(louezDb.apiEffects)
        .where(eq(louezDb.apiEffects.storeId, STORE));
      assert.equal(
        after.filter((row) => row.type === "store.stripeAccountMigratedEmail").length,
        1,
      );
    });

    test("an event that says charges are enabled, of an account Stripe now holds disabled, switches nothing", async () => {
      assert.equal(await accountUpdated(STANDARD, true, false), 200);
      assert.deepEqual(await storeRow(), untouched);
      assert.equal((await accountRows())[STANDARD], "onboarding");
      assert.ok(calls.some(([name, id]) => name === "stripe.accounts.retrieve" && id === STANDARD));
      assert.ok(
        calls.some(
          ([name, entry]) =>
            name === "log.info" &&
            JSON.stringify(entry).includes("migration_charges_not_enabled") &&
            JSON.stringify(entry).includes('"staleEvent":true'),
        ),
      );

      // Stripe does not answer the read: 5xx, Stripe sends the event again.
      accountsAtStripe.clear();
      assert.equal(
        await post({
          type: "account.updated",
          account: STANDARD,
          data: { object: accountObject(STANDARD, true) },
        }),
        500,
      );
      assert.deepEqual(await storeRow(), untouched);
      assert.ok(
        calls.some(
          ([name, entry]) =>
            name === "log.error" &&
            JSON.stringify(entry).includes('"reason_code":"account_read_failed"'),
        ),
      );
    });

    test("a store that disconnects while onboarding: Stripe's late word on the new account neither switches nor connects it", async () => {
      // As the route loads it.
      const { writeConnectColumns }: typeof import("@louez/api/services/stripe-connect") =
        nodeModule.createRequire(import.meta.url)("@louez/api/services/stripe-connect");
      await writeConnectColumns(STORE, {
        stripeAccountId: null,
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      assert.equal((await accountRows())[STANDARD], "canceled");

      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: null,
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      assert.deepEqual(await accountRows(), {
        [EXPRESS]: "legacy_refund_only",
        [STANDARD]: "canceled",
        [GIVEN_UP]: "canceled",
      });
    });

    test("a switch that fails answers 5xx, logs why, and leaves the Express account active", async () => {
      await raw.query(
        `CREATE TRIGGER test_refuse_switch BEFORE UPDATE ON stores FOR EACH ROW
           IF NEW.stripe_account_id = '${STANDARD}' THEN
             SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'refused by the test';
           END IF`,
      );
      assert.equal(await accountUpdated(STANDARD, true), 500);
      assert.deepEqual(await storeRow(), untouched);
      assert.equal((await accountRows())[STANDARD], "onboarding");
      assert.ok(
        calls.some(
          ([name, entry]) =>
            name === "log.error" &&
            JSON.stringify(entry).includes('"reason_code":"account_switch_failed"'),
        ),
      );
      // Counted for analytics, on the store, with nothing else of the failure.
      assert.deepEqual(
        calls.filter(([name]) => name === "captureStripeAccountMigrationSwitchFailed"),
        [["captureStripeAccountMigrationSwitchFailed", STORE]],
      );
    });

    test("the account the store left, or gave up: what Stripe says of it changes nothing of the store", async () => {
      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.equal(await accountUpdated(EXPRESS, false), 200);
      assert.equal(await accountUpdated(GIVEN_UP, false), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: STANDARD,
        stripeChargesEnabled: true,
        stripeOnboardingComplete: true,
      });
    });

    test("the store's active account: its charges and onboarding are written, as before", async () => {
      assert.equal(await accountUpdated(EXPRESS, false), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: EXPRESS,
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      // Its details submitted: the handoff for Stripe's form is done.
      assert.ok(calls.some(([name]) => name === "completeActiveHandoff"));
    });

    test("deauthorized, the onboarding account is given up and the account left dated: the active one untouched", async () => {
      assert.equal(await deauthorized(STANDARD), 200);
      assert.deepEqual(await storeRow(), untouched);
      assert.equal((await accountRows())[STANDARD], "canceled deauthorized");

      // Moved to another account later: the Express account's deauthorization stops nothing.
      await louezDb.db.insert(louezDb.storeStripeAccounts).values({
        id: nextId("ssa"),
        storeId: STORE,
        stripeAccountId: "acct_migration_next",
        status: "onboarding",
      });
      assert.equal(await accountUpdated("acct_migration_next", true), 200);
      assert.equal(await deauthorized(EXPRESS), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: "acct_migration_next",
        stripeChargesEnabled: true,
        stripeOnboardingComplete: true,
      });
      assert.equal((await accountRows())[EXPRESS], "legacy_refund_only deauthorized");
    });

    test("deauthorized, the active account stops charging and stays named", async () => {
      assert.equal(await deauthorized(EXPRESS), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: EXPRESS,
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      assert.equal((await accountRows())[EXPRESS], "active deauthorized");
    });

    test("deauthorized, the active account takes no later word of Stripe sent before: no charges, no handoff, no notification", async () => {
      assert.equal(await deauthorized(EXPRESS), 200);
      calls.length = 0;
      // An account.updated sent before the deauthorization, delivered after it.
      assert.equal(await accountUpdated(EXPRESS, true), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: EXPRESS,
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      assert.deepEqual(
        calls
          .map(([name]) => name)
          .filter((name) => name === "completeActiveHandoff" || name === "notifyStripeConnected"),
        [],
      );
      assert.ok(
        calls.some(
          ([name, entry]) =>
            name === "log.info" && JSON.stringify(entry).includes('"issue":"account_not_active"'),
        ),
      );
    });

    test("deauthorized, the active account gives up the onboarding: Stripe's late word on it neither switches the store nor lets it charge", async () => {
      assert.equal(await deauthorized(EXPRESS), 200);
      assert.deepEqual(await accountRows(), {
        [EXPRESS]: "active deauthorized",
        [STANDARD]: "canceled",
        [GIVEN_UP]: "canceled",
      });

      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.deepEqual(await storeRow(), {
        stripeAccountId: EXPRESS,
        stripeChargesEnabled: false,
        stripeOnboardingComplete: false,
      });
      assert.equal((await accountRows())[STANDARD], "canceled");
    });

    test("an extension paid on the Express account after the store moved is completed there, and nowhere else", async () => {
      const reservationId = `res_acct_migrate_${String(++counter).padStart(4, "0")}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: STORE,
        customerId: "customer",
        number: reservationId,
        status: "confirmed",
        startDate: new Date("2027-02-01T09:00:00Z"),
        endDate: new Date("2027-02-03T09:00:00Z"),
        subtotalAmount: "80.00",
        depositAmount: "0.00",
        totalAmount: "80.00",
        currency: "EUR",
      });
      // Its checkout opened on the Express account, before attempts kept their account.
      const extensionId = nextId("ext");
      const sessionId = "cs_migration_extension";
      await louezDb.db.insert(louezDb.reservationActivity).values({
        id: extensionId,
        reservationId,
        activityType: "modified",
        metadata: {
          kind: "rental_extension",
          status: "checkout",
          requestedEndMs: Date.UTC(2027, 1, 4, 9),
          expiresMs: Date.UTC(2030, 0, 1),
          fingerprint: "fingerprint",
          originalEndDate: "2027-02-03T09:00:00.000Z",
          supplement: 20,
          currency: "EUR",
          sessionId,
          sessionChargeMinor: 2000,
          plan: {
            subtotalAmount: "100.00",
            totalAmount: "100.00",
            subtotalExclTax: null,
            taxAmount: null,
            taxRate: null,
            items: [],
          },
        },
      });

      // The store moves to its Standard account: the open session keeps the Express one.
      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.equal((await storeRow())?.stripeAccountId, STANDARD);
      const [attempt] = await louezDb.db
        .select({ metadata: louezDb.reservationActivity.metadata })
        .from(louezDb.reservationActivity)
        .where(eq(louezDb.reservationActivity.id, extensionId));
      assert.equal(Reflect.get(Object(attempt?.metadata), "stripeAccountId"), EXPRESS);

      const completed = (account: string) =>
        post({
          type: "checkout.session.completed",
          account,
          data: {
            object: {
              id: sessionId,
              object: "checkout.session",
              mode: "payment",
              status: "complete",
              payment_status: "paid",
              payment_intent: "pi_migration_extension",
              amount_total: 2000,
              currency: "eur",
              created: 1_800_000_000,
              metadata: { reservationId, extensionId },
            },
          },
        });

      calls.length = 0;
      assert.equal(await completed(EXPRESS), 200);
      assert.deepEqual(
        calls.filter(([name]) => name !== "log.info"),
        [
          ["stripe.paymentIntents.retrieve", "pi_migration_extension", EXPRESS],
          ["completeExtensionPayment", sessionId, EXPRESS],
        ],
      );

      // The store's Standard account did not create the session: refused before anything.
      calls.length = 0;
      assert.equal(await completed(STANDARD), 200);
      assert.equal(
        calls.some(([name]) => name === "completeExtensionPayment"),
        false,
      );
      assert.ok(
        calls.some(
          ([name, entry]) =>
            name === "log.error" && JSON.stringify(entry).includes("connected_account_mismatch"),
        ),
      );
    });

    test("stores of one merchant sharing an account each hear its events", async () => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: EXPRESS })
        .where(eq(louezDb.stores.id, OTHER_STORE));
      await louezDb.db
        .update(louezDb.storeStripeAccounts)
        .set({ stripeAccountId: EXPRESS })
        .where(eq(louezDb.storeStripeAccounts.storeId, OTHER_STORE));
      const flags = async () =>
        Object.fromEntries(
          (
            await louezDb.db
              .select({ id: louezDb.stores.id, charges: louezDb.stores.stripeChargesEnabled })
              .from(louezDb.stores)
          ).map((row) => [row.id, row.charges]),
        );

      // Stripe disables the shared account: both stores stop charging.
      assert.equal(await accountUpdated(EXPRESS, false), 200);
      assert.deepEqual(await flags(), { [STORE]: false, [OTHER_STORE]: false });
      assert.equal(await accountUpdated(EXPRESS, true), 200);
      assert.deepEqual(await flags(), { [STORE]: true, [OTHER_STORE]: true });

      // The first store moves to its Standard account; the other keeps the shared one.
      assert.equal(await accountUpdated(STANDARD, true), 200);
      assert.equal((await storeRow())?.stripeAccountId, STANDARD);
      assert.equal(await accountUpdated(EXPRESS, false), 200);
      assert.deepEqual(await flags(), { [STORE]: true, [OTHER_STORE]: false });

      // The shared account leaves the platform: the store still on it stops charging.
      assert.equal(await deauthorized(EXPRESS), 200);
      assert.equal((await accountRows())[EXPRESS], "legacy_refund_only deauthorized");
      assert.deepEqual(await flags(), { [STORE]: true, [OTHER_STORE]: false });
      const [otherRow] = await louezDb.db
        .select({ deauthorizedAt: louezDb.storeStripeAccounts.deauthorizedAt })
        .from(louezDb.storeStripeAccounts)
        .where(eq(louezDb.storeStripeAccounts.storeId, OTHER_STORE));
      assert.ok(otherRow?.deauthorizedAt instanceof Date);
    });

    test("every account of a store is known to the webhook, onboarding, left and given up alike", async () => {
      await louezDb.db
        .update(louezDb.storeStripeAccounts)
        .set({ status: "legacy_refund_only" })
        .where(eq(louezDb.storeStripeAccounts.stripeAccountId, EXPRESS));
      for (const account of [EXPRESS, STANDARD, GIVEN_UP]) {
        assert.deepEqual(
          await accounts.connectedAccountOwner(account),
          { storeId: STORE },
          account,
        );
      }
      const payment = await unnamedStripePayment();
      await louezDb.db
        .update(louezDb.payments)
        .set({ stripeAccountId: PAID_ONLY })
        .where(eq(louezDb.payments.id, payment.id));
      assert.deepEqual(await accounts.connectedAccountOwner(PAID_ONLY), { storeId: STORE });
      assert.equal(await accounts.connectedAccountOwner("acct_migration_unknown"), null);
    });

    test("the accounts a store took payments on: the active one, those it left, those its payments name", async () => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: STANDARD })
        .where(eq(louezDb.stores.id, STORE));
      await louezDb.db
        .update(louezDb.storeStripeAccounts)
        .set({ status: "legacy_refund_only" })
        .where(eq(louezDb.storeStripeAccounts.stripeAccountId, EXPRESS));
      const payment = await unnamedStripePayment();
      await louezDb.db
        .update(louezDb.payments)
        .set({ stripeAccountId: PAID_ONLY })
        .where(eq(louezDb.payments.id, payment.id));

      const cases: ReadonlyArray<readonly [store: string, account: string, known: boolean]> = [
        [STORE, STANDARD, true],
        [STORE, EXPRESS, true],
        [STORE, PAID_ONLY, true],
        // An account given up took no payment.
        [STORE, GIVEN_UP, false],
        [STORE, OTHER_ACCOUNT, false],
        [OTHER_STORE, EXPRESS, false],
        [OTHER_STORE, OTHER_ACCOUNT, true],
      ];
      for (const [storeId, account, known] of cases) {
        assert.equal(
          await accounts.isStoreConnectedAccount(storeId, account),
          known,
          `${storeId} ${account}`,
        );
      }
    });
  },
);
