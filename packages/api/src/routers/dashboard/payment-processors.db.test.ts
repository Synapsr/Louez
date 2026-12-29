import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import { PROCESSOR_KEYS } from "@louez/payments/manifests";
import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import { createMemoryStorage } from "../../platform/memory-storage";
import type { ApiEvent, ApiPorts } from "../../platform/ports";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "payment-processors-test-secret";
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
          return id ? { user: { id, email: `${id}@pp.test` } } : null;
        },
      },
    },
  },
});

// The processors a store connects with its own key: tried there first, kept encrypted and
// never shown again, one of them in use at a time. By a person who manages the settings,
// never on a demo store. Mollie is a fake behind `fetch`; the database is real.

const OWNER = "pp_owner_user_000001";
const MEMBER = "pp_member_user_00001";
const STORE = "pp_store_a_000000001";
const DEMO_STORE = "pp_store_demo_000001";
const KEY = "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM";
const SWIKLY = {
  accountId: "a84f6ed1-a668-86e7-9697-01a2a78ecf94",
  apiKey: "api-7kQ2mZ9xT4vB8nL1cR6wY3pD5sF0gH",
};

describe(
  "the store's own processors from the dashboard (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orpc: typeof import("@orpc/server");
    let orm: typeof import("drizzle-orm");
    let router: typeof import("./payment-processors").dashboardPaymentProcessorsRouter;
    const realFetch = globalThis.fetch;

    let events: ApiEvent[] = [];
    let connect = true;
    let keepsKeys = true;
    let stillOpen = 0;
    let closed: string[] = [];
    let mollie: { status: number; methods: string[]; verified: boolean };

    const sealed = new Map<string, Readonly<Record<string, string>>>();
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
      // Only whether Louez has a Stripe Connect of its own is read here.
      stripeConnect: () =>
        connect ? ({} as ReturnType<NonNullable<ApiPorts["stripeConnect"]>>) : null,
      paymentProcessors: {
        canKeepKeys: () => keepsKeys,
        encryptCredentials: (credentials) => {
          const credentialsEncrypted = `sealed-${sealed.size}`;
          sealed.set(credentialsEncrypted, credentials);
          return { credentialsEncrypted, keyVersion: 1 };
        },
        readCredentials: async (storeId, processor) =>
          sealed.get((await connections(storeId))[processor]?.credentialsEncrypted ?? "") ?? null,
        closeOpenPages: async (_storeId, processor) => {
          closed.push(processor);
          return { stillOpen };
        },
      },
    };

    before(async () => {
      database = await createTestDatabase("api_payment_processors");
      louezDb = await import("@louez/db");
      orpc = await import("@orpc/server");
      orm = await import("drizzle-orm");
      router = (await import("./payment-processors")).dashboardPaymentProcessorsRouter;
      globalThis.fetch = async (input) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.host === "api.v2.swikly.com") {
          return Response.json({
            accounts: [{ id: SWIKLY.accountId, tradeName: "Ar Mor Swikly", currency: "EUR" }],
          });
        }
        assert.equal(url.host, "api.mollie.com");
        if (mollie.status !== 200) return new Response("{}", { status: mollie.status });
        return url.pathname === "/v2/methods"
          ? Response.json({ _embedded: { methods: mollie.methods.map((id) => ({ id })) } })
          : Response.json({
              name: "Ar Mor Location",
              mode: "live",
              status: mollie.verified ? "verified" : "unverified",
            });
      };
      await louezDb.db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@pp.test" },
        { id: MEMBER, email: "member@pp.test" },
      ]);
    });

    after(async () => {
      globalThis.fetch = realFetch;
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      const { db } = louezDb;
      for (const table of [
        louezDb.apiOperations,
        louezDb.storePaymentConnections,
        louezDb.storeMembers,
        louezDb.stores,
      ]) {
        await db.delete(table);
      }
      events = [];
      closed = [];
      sealed.clear();
      connect = true;
      keepsKeys = true;
      stillOpen = 0;
      mollie = { status: 200, methods: ["creditcard"], verified: true };
      const settings = {
        reservationMode: "payment" as const,
        advanceNoticeMinutes: 0,
        currency: "EUR",
        country: "FR",
      };
      await db.insert(louezDb.stores).values([
        { id: STORE, userId: OWNER, name: "A", slug: "pp-a", settings },
        { id: DEMO_STORE, userId: OWNER, name: "D", slug: "pp-d", settings, demoVertical: "surf" },
      ]);
      await db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: STORE, userId: MEMBER, role: "member" },
        { storeId: DEMO_STORE, userId: OWNER, role: "owner" },
      ]);
    });

    const client = (
      options: { user?: string; store?: string } = {},
    ): RouterClient<typeof router> => {
      const context: BaseContext = {
        headers: new Headers({
          [SESSION_HEADER]: options.user ?? OWNER,
          cookie: `louez_active_store=${options.store ?? STORE}`,
        }),
        transport: "rpc",
        ports,
        receipt: {},
      };
      return orpc.createRouterClient(router, {
        context,
        path: ["dashboard", "paymentProcessors"],
      });
    };
    const connections = async (storeId = STORE) =>
      Object.fromEntries(
        (
          await louezDb.db
            .select()
            .from(louezDb.storePaymentConnections)
            .where(orm.eq(louezDb.storePaymentConnections.storeId, storeId))
        ).map((row) => [row.processor, row]),
      );
    const inUse = async () => {
      const [row] = await louezDb.db
        .select({ processor: louezDb.stores.paymentProcessor })
        .from(louezDb.stores)
        .where(orm.eq(louezDb.stores.id, STORE));
      return row?.processor;
    };
    const withStripe = () =>
      louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: "acct_1", stripeChargesEnabled: true })
        .where(orm.eq(louezDb.stores.id, STORE));
    const codeOf = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (error) {
        assert.ok(error instanceof orpc.ORPCError, String(error));
        assert.ok(!JSON.stringify(error).includes(KEY));
        return error.data?.code;
      }
      return assert.fail("the call went through");
    };
    const connectMollie = (apiKey = KEY) =>
      client().connect({ processor: "mollie", credentials: { apiKey } });

    test("a key that works is kept sealed, shown by its end, and opens the payments at once", async () => {
      assert.deepEqual(await connectMollie(` ${KEY} `), { status: "ready", mode: "live" });

      const { mollie: row } = await connections();
      assert.deepEqual(sealed.get(row?.credentialsEncrypted ?? ""), { apiKey: KEY });
      assert.equal(await inUse(), "mollie");
      const listed = await client().list({});
      assert.equal(listed.chosen, "mollie");
      assert.deepEqual(listed.processors.find(({ key }) => key === "mollie")?.connection, {
        mode: "live",
        accountName: "Ar Mor Location",
        keyHint: "live_…lXsM",
        refused: false,
        pageRefused: false,
      });
      assert.ok(!JSON.stringify(listed).includes(KEY));
      const recorded = await louezDb.db.select().from(louezDb.apiOperations);
      assert.ok(!JSON.stringify(recorded).includes(KEY));
      assert.deepEqual(
        events.map((event) => event.type === "store.paymentProcessorChanged" && event.action),
        ["connected"],
      );
    });

    test("a key misshapen, refused, or left without an answer is not kept", async () => {
      assert.equal(await codeOf(connectMollie("not a key")), "PAYMENT_PROCESSOR_KEY_MALFORMED");
      mollie.status = 401;
      assert.equal(await codeOf(connectMollie()), "PAYMENT_PROCESSOR_KEY_REFUSED");
      mollie.status = 503;
      assert.equal(await codeOf(connectMollie()), "PAYMENT_PROCESSOR_UNAVAILABLE");
      keepsKeys = false;
      assert.equal(await codeOf(connectMollie()), "PAYMENT_PROCESSORS_NOT_CONFIGURED");
      assert.deepEqual(await connections(), {});
      assert.equal(await inUse(), null);
    });

    test("a processor that does not charge the store's currency is refused", async () => {
      const credentials = { keyId: "rzp_live_AbCdEfGh1234", keySecret: "s3cr3ts3cr3ts3cr3t" };
      assert.equal(
        await codeOf(client().connect({ processor: "razorpay", credentials })),
        "PAYMENT_PROCESSOR_CURRENCY",
      );
      const { processors } = await client().list({});
      const razorpay = processors.find(({ key }) => key === "razorpay");
      assert.deepEqual([razorpay?.chargesCurrency, razorpay?.opensInCountry], [false, false]);
    });

    test("an account with something left to do keeps its key, and takes over only once done", async () => {
      await withStripe();
      mollie.methods = ["banktransfer"];
      assert.equal((await connectMollie()).status, "no_payment_method");
      assert.equal(await inUse(), null);
      assert.equal(
        await codeOf(client().choose({ processor: "mollie" })),
        "PAYMENT_PROCESSOR_NOT_READY",
      );
      mollie.methods = ["ideal"];
      await client().choose({ processor: "mollie" });
      assert.equal(await inUse(), "mollie");
    });

    test("the store goes back to Stripe, or to another it connected, and never to nothing by mistake", async () => {
      await connectMollie();
      assert.equal(
        await codeOf(client().choose({ processor: "stripe_connect" })),
        "PAYMENT_PROCESSOR_NOT_CONNECTED",
      );
      await withStripe();
      await client().choose({ processor: "stripe_connect" });
      assert.equal(await inUse(), null);
      assert.ok((await connections()).mollie, "the key stays, for the pages already open");
      assert.equal(
        await codeOf(client().choose({ processor: "razorpay" })),
        "PAYMENT_PROCESSOR_CURRENCY",
      );
    });

    test("a service for deposits alone takes the deposits, and leaves the payments where they are", async () => {
      await connectMollie();
      assert.equal((await client().list({})).chosenForDeposits, null);
      const connected = await client().connect({ processor: "swikly", credentials: SWIKLY });
      assert.deepEqual(connected, { status: "ready", mode: "live" });
      assert.equal(await inUse(), "mollie");
      assert.equal((await client().list({})).chosenForDeposits, "swikly");
      assert.equal(
        await codeOf(client().choose({ processor: "swikly" })),
        "PAYMENT_PROCESSOR_NOT_OFFERED",
      );
      await client().disconnect({ processor: "swikly" });
      assert.equal((await client().list({})).chosenForDeposits, null);
      assert.equal(await inUse(), "mollie");
    });

    test("another processor may take the deposits alone, and give them back to the payments", async () => {
      await withStripe();
      const credentials = { apiKey: KEY };
      await client().connect({ processor: "mollie", credentials, use: "deposits" });
      assert.equal(await inUse(), null, "Stripe keeps the payments");
      assert.equal((await client().list({})).chosenForDeposits, "mollie");
      await client().chooseForDeposits({ processor: null });
      assert.equal((await client().list({})).chosenForDeposits, null);
      await client().chooseForDeposits({ processor: "mollie" });
      assert.equal((await client().list({})).chosenForDeposits, "mollie");
      assert.equal(
        await codeOf(client().chooseForDeposits({ processor: "paypal" })),
        "PAYMENT_PROCESSOR_NOT_CONNECTED",
      );
      assert.deepEqual(
        events.map((event) => event.type === "store.paymentProcessorChanged" && event.action),
        ["connected", "chosen_for_deposits", "chosen_for_deposits"],
      );
    });

    test("a key goes only once no customer can pay on its pages, unless it is already refused", async () => {
      await connectMollie();
      stillOpen = 1;
      assert.equal(
        await codeOf(client().disconnect({ processor: "mollie" })),
        "PAYMENT_PROCESSOR_PAGES_OPEN",
      );
      assert.equal(await inUse(), "mollie");
      await louezDb.db.update(louezDb.storePaymentConnections).set({ refusedAt: new Date() });
      await client().disconnect({ processor: "mollie" });
      assert.deepEqual(await connections(), {});
      assert.equal(await inUse(), null);
      assert.deepEqual(closed, ["mollie", "mollie", "mollie"]);
    });

    test("Stripe is offered by key only where Louez has no Stripe of its own", async () => {
      const keys = async () => (await client().list({})).processors.map(({ key }) => key);
      const others = PROCESSOR_KEYS.filter((key) => key !== "stripe");
      assert.deepEqual(await keys(), others);
      const credentials = { apiKey: "rk_live_51AbCdEfGhIjKlMnOp" };
      assert.equal(
        await codeOf(client().connect({ processor: "stripe", credentials })),
        "PAYMENT_PROCESSOR_NOT_OFFERED",
      );
      connect = false;
      assert.deepEqual(await keys(), ["stripe", ...others]);
    });

    test("a member who does not manage the settings, and a demo store, change nothing", async () => {
      const credentials = { apiKey: KEY };
      const calls = (api: ReturnType<typeof client>) => [
        () => api.connect({ processor: "mollie", credentials }),
        () => api.choose({ processor: "mollie" }),
        () => api.disconnect({ processor: "mollie" }),
      ];
      for (const call of calls(client({ user: MEMBER }))) {
        assert.equal(await codeOf(call()), "PERMISSION_DENIED");
      }
      for (const call of calls(client({ store: DEMO_STORE }))) {
        assert.ok(await codeOf(call()));
      }
      assert.equal(sealed.size, 0);
    });
  },
);
