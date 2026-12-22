import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { RouterClient } from "@orpc/server";

import { billingSettingsErrors, type BillingDetails } from "../../contracts/billing";
import { subscriptionErrors } from "../../contracts/subscriptions";
import type { BaseContext } from "../../context";
import { createMemoryStorage } from "../../platform/memory-storage";
import type { ApiPorts } from "../../platform/ports";
import type { BillingSettingsPort } from "../../platform/ports/billing-settings";
import type { SubscriptionsPort } from "../../platform/ports/subscriptions";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "subscriptions-test-secret";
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
          return id ? { user: { id, email: `${id}@sb.test` } } : null;
        },
      },
    },
  },
});

// Who may change the store's Louez plan and billing from the dashboard, on which store,
// and what each procedure hands the app and answers. The app's own code (Stripe, the
// billing service) is a fake: apps/web lib/billing/legacy-guard.db.test.ts runs it.

const OWNER = "sb_owner_user_000001";
const MEMBER = "sb_member_user_00001";
const STORE = "sb_store_a_000000001";
const DEMO_STORE = "sb_store_demo_000001";
const NATIVE_APP = "Mozilla/5.0 (Linux) LouezApp/1.0.0 (android; protocol 1)";
const CHECKOUT = "https://checkout.stripe.test/c/1";
const PORTAL = "https://billing.stripe.test/p/1";
const NEW_PLAN_AT = new Date("2027-01-01T00:00:00Z");

const DETAILS: BillingDetails = {
  legalName: "Brest Surf",
  email: "compta@brest.test",
  line1: "1 rue du Port",
  line2: "",
  postalCode: "29200",
  city: "Brest",
  state: "",
  country: "FR",
  vatNumber: "",
};

describe(
  "the store's Louez plan and billing from the dashboard (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orpc: typeof import("@orpc/server");
    let routers: {
      subscriptions: typeof import("./subscriptions").dashboardSubscriptionsRouter;
      billing: typeof import("./billing").dashboardBillingRouter;
    };

    /** What the app was asked, in order. */
    let asked: unknown[][] = [];
    /** What the app answers the next call with instead, when set. */
    let refusal: Error | null = null;
    let subscriptionEnded = false;
    const app = <T>(answer: T, ...call: unknown[]): Promise<T> => {
      asked.push(call);
      return refusal ? Promise.reject(refusal) : Promise.resolve(answer);
    };
    const subscriptions: SubscriptionsPort = {
      openPlanCheckout: (store, choice, referral) =>
        app({ url: CHECKOUT, sessionId: "cs_1" }, "checkout", store.id, choice, referral),
      previewPlanChange: (storeId, change) =>
        app({ kind: "at_period_end", at: NEW_PLAN_AT }, "preview", storeId, change),
      changePlan: (store, change, referral) =>
        app(
          subscriptionEnded ? { url: CHECKOUT } : { success: true },
          "change",
          store.id,
          change,
          referral,
        ),
      keepCurrentPlan: (storeId) => app(undefined, "keep", storeId),
      openCustomerPortal: (storeId) => app({ url: PORTAL }, "customer portal", storeId),
      openBillingPortal: (storeId) => app({ url: PORTAL }, "billing portal", storeId),
      cancel: (storeId) => app(undefined, "cancel", storeId),
      switchToPayAsYouGo: (storeId) =>
        app({ mode: "deferred", effectiveAt: NEW_PLAN_AT }, "payg", storeId),
      reactivate: (storeId) => app(undefined, "reactivate", storeId),
    };
    const billingSettings: BillingSettingsPort = {
      saveDetails: (viewer, details) => app(undefined, "details", viewer, details),
      openCardSetup: (viewer) => app({ url: CHECKOUT }, "card", viewer),
    };
    const ports: ApiPorts = {
      planFeatures: async () => ({ apiAccess: true }),
      runReservationEffects: async () => {},
      insurance: { createContract: async () => null, cancelContract: async () => {} },
      newStores: createTestNewStores(),
      dispatchEffects: () => {},
      storage: createMemoryStorage(),
      urls: createTestUrls(),
      afterCommit: () => {},
      subscriptions,
      billingSettings,
    };

    before(async () => {
      database = await createTestDatabase("api_subscriptions");
      louezDb = await import("@louez/db");
      orpc = await import("@orpc/server");
      routers = {
        subscriptions: (await import("./subscriptions")).dashboardSubscriptionsRouter,
        billing: (await import("./billing")).dashboardBillingRouter,
      };
      const { db } = louezDb;
      await db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@sb.test" },
        { id: MEMBER, email: "member@sb.test" },
      ]);
      await db.insert(louezDb.stores).values([
        { id: STORE, userId: OWNER, name: "A", slug: "sb-a" },
        { id: DEMO_STORE, userId: OWNER, name: "Demo", slug: "sb-demo", demoVertical: "surf" },
      ]);
      await db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: STORE, userId: MEMBER, role: "member" },
        { storeId: DEMO_STORE, userId: OWNER, role: "owner" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      asked = [];
      refusal = null;
      subscriptionEnded = false;
      await louezDb.db.delete(louezDb.apiOperations);
    });

    const client = (
      options: { user?: string; store?: string; userAgent?: string } = {},
    ): RouterClient<typeof routers> => {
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
      return orpc.createRouterClient(routers, { context, path: ["dashboard"] });
    };

    /** The code and the translation key the dashboard reads from a refusal. */
    const refusalOf = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (error) {
        assert.ok(error instanceof orpc.ORPCError, String(error));
        return [error.data?.code, error.data?.i18nKey ?? error.message];
      }
      return assert.fail("the call went through");
    };

    const CHANGE = { planSlug: "ultra", interval: "yearly", currency: "eur" } as const;
    /** The plan's procedures; `purchase`: one that buys something, never run in the app. */
    const actions = (api: ReturnType<typeof client>["subscriptions"]) => [
      {
        purchase: true,
        run: () => api.createCheckout({ planSlug: "pro", interval: "monthly" }),
      },
      { purchase: true, run: () => api.changePlan(CHANGE) },
      { purchase: true, run: () => api.openCustomerPortal({}) },
      { purchase: true, run: () => api.openBillingPortal({}) },
      { purchase: true, run: () => api.switchToPayAsYouGo({}) },
      { purchase: true, run: () => api.reactivate({}) },
      { purchase: false, run: () => api.previewPlanChange(CHANGE) },
      { purchase: false, run: () => api.keepCurrentPlan({}) },
      { purchase: false, run: () => api.cancel({}) },
    ];

    test("a member who does not manage the settings, and a demo store, are refused every plan action", async () => {
      for (const { run } of actions(client({ user: MEMBER }).subscriptions)) {
        assert.deepEqual(await refusalOf(run()), ["PERMISSION_DENIED", "errors.permissionDenied"]);
      }
      for (const { run } of actions(client({ store: DEMO_STORE }).subscriptions)) {
        assert.deepEqual(await refusalOf(run()), [
          "DEMO_STORE_REFUSED",
          "errors.demoStoreActionDisabled",
        ]);
      }
      assert.deepEqual(asked, []);
    });

    test("inside the Louez app nothing is bought; the plan is still previewed, kept and ended", async () => {
      const refused = ["NATIVE_APP_PURCHASE_REFUSED", "errors.nativeAppPurchaseUnavailable"];
      const api = client({ userAgent: NATIVE_APP });
      for (const { purchase, run } of actions(api.subscriptions)) {
        if (purchase) assert.deepEqual(await refusalOf(run()), refused);
        else await run();
      }
      assert.deepEqual(await refusalOf(api.billing.openCardSetup({})), refused);
      assert.deepEqual(
        asked.map(([call]) => call),
        ["preview", "keep", "cancel"],
      );
    });

    test("a plan is bought on Stripe's page, with the affiliate code the browser holds, whatever it is", async () => {
      const api = client().subscriptions;
      const choice = { planSlug: "pro", interval: "monthly", offerVersion: 3 } as const;
      for (const affiliateReferral of ["klb_1", "x".repeat(2000), null]) {
        assert.deepEqual(await api.createCheckout({ ...choice, affiliateReferral }), {
          url: CHECKOUT,
        });
      }
      await api.createCheckout(choice);
      assert.deepEqual(asked, [
        ["checkout", STORE, choice, "klb_1"],
        ["checkout", STORE, choice, "x".repeat(2000)],
        ["checkout", STORE, choice, null],
        ["checkout", STORE, choice, null],
      ]);
      // Stripe's one-time address is never kept.
      const operations = await louezDb.db.select().from(louezDb.apiOperations);
      assert.ok(operations.length === 4 && operations.every((row) => row.result === null));
    });

    test("a plan changes in place, or answers the Checkout of a store with no subscription left", async () => {
      const api = client().subscriptions;
      assert.deepEqual(await api.previewPlanChange(CHANGE), {
        kind: "at_period_end",
        at: NEW_PLAN_AT,
      });
      assert.deepEqual(await api.changePlan({ ...CHANGE, affiliateReferral: "klb_1" }), {
        success: true,
      });
      subscriptionEnded = true;
      assert.deepEqual(await api.changePlan(CHANGE), { url: CHECKOUT });
      assert.deepEqual(asked, [
        ["preview", STORE, CHANGE],
        ["change", STORE, CHANGE, "klb_1"],
        ["change", STORE, CHANGE, null],
      ]);
    });

    test("the other plan actions act on the active store", async () => {
      const api = client().subscriptions;
      assert.deepEqual(await api.openCustomerPortal({}), { url: PORTAL });
      assert.deepEqual(await api.openBillingPortal({}), { url: PORTAL });
      assert.deepEqual(await api.keepCurrentPlan({}), { success: true });
      assert.deepEqual(await api.cancel({}), { success: true });
      assert.deepEqual(await api.switchToPayAsYouGo({}), {
        mode: "deferred",
        effectiveAt: NEW_PLAN_AT,
      });
      assert.deepEqual(await api.reactivate({}), { success: true });
      assert.deepEqual(
        asked,
        ["customer portal", "billing portal", "keep", "cancel", "payg", "reactivate"].map(
          (call) => [call, STORE],
        ),
      );
    });

    test("a refusal of the app reaches the dashboard, and is recorded as one; an unexpected failure is unknown", async () => {
      refusal = subscriptionErrors.paymentFailed();
      assert.deepEqual(await refusalOf(client().subscriptions.changePlan(CHANGE)), [
        "PLAN_PAYMENT_FAILED",
        "errors.planPaymentFailed",
      ]);
      refusal = new Error("Stripe is down");
      await assert.rejects(client().subscriptions.cancel({}));
      const operations = await louezDb.db.select().from(louezDb.apiOperations);
      assert.deepEqual(operations.map((row) => row.status).sort(), ["failed", "unknown"]);
    });

    test("the billing settings are changed for the caller as they are on the store; the app decides who may", async () => {
      const viewer = (userId: string, role: string) => ({
        store: { id: STORE, role },
        isPlatformAdmin: false,
        userId,
      });
      const api = client().billing;
      assert.deepEqual(await api.saveDetails(DETAILS), { ok: true });
      assert.deepEqual(await api.openCardSetup({}), { url: CHECKOUT });
      refusal = billingSettingsErrors.ownerOnly();
      for (const call of [
        client({ user: MEMBER }).billing.saveDetails(DETAILS),
        client({ user: MEMBER }).billing.openCardSetup({}),
      ]) {
        assert.deepEqual(await refusalOf(call), ["PERMISSION_DENIED", "errors.permissionDenied"]);
      }
      assert.deepEqual(asked, [
        ["details", viewer(OWNER, "owner"), DETAILS],
        ["card", viewer(OWNER, "owner")],
        ["details", viewer(MEMBER, "member"), DETAILS],
        ["card", viewer(MEMBER, "member")],
      ]);
    });

    test("refused billing details name their fields; a demo store adds no card", async () => {
      refusal = billingSettingsErrors.detailsInvalid(["vatNumber", "city"]);
      await assert.rejects(client().billing.saveDetails(DETAILS), (error) => {
        assert.ok(error instanceof orpc.ORPCError);
        assert.equal(error.data.code, "BILLING_DETAILS_INVALID");
        assert.deepEqual(error.data.details, { fields: ["vatNumber", "city"] });
        return true;
      });
      assert.deepEqual(await refusalOf(client({ store: DEMO_STORE }).billing.openCardSetup({})), [
        "DEMO_STORE_REFUSED",
        "errors.demoStoreActionDisabled",
      ]);
    });
  },
);
