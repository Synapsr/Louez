import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as nodeModule from "node:module";
import { pathToFileURL } from "node:url";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import {
  createTestDatabase,
  raceOnLockedRow,
  skipWithoutTestDatabase,
  type TestDatabase,
  waitForLockWaits,
} from "@louez/db/testing";

import type { StripeRefundsPort } from "@louez/api";
import type { DatabaseOnConnection, Transaction } from "@louez/db";

import type {
  ConnectedBalance,
  ProviderRefund,
  RefundAnswer,
  StripeRefundPort,
} from "@/lib/reservations/stripe-refund-stripe";
import { closeNetworkForSuite } from "@/lib/testing/network-guard";

// An agent refunds a payment taken online (refund_payment, POST /payments/{id}/refunds),
// through the real MCP and OpenAPI handlers, with an API key, on a database, the key's
// owner approving through the dashboard's RPC handler, as the approval's page does. The
// app's own port runs (lib/api/stripe-refunds-port.ts) on the app's refund operation;
// only Stripe is a fake, and the network is closed.

// @louez/types, @louez/utils and @louez/validations are CommonJS under tsx: their
// names are handed to the loader, as packages/mcp's preload does.
const here = createRequire(import.meta.url);
const fromApi = createRequire(here.resolve("@louez/api/platform/actor"));
const apiDependencyUrl = (name: string) => pathToFileURL(fromApi.resolve(name)).href;
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  mock.module(apiDependencyUrl(name), { namedExports: fromApi(name) });
}
const SESSION_HEADER = "x-test-session-user";
const ASSISTANT_HEADER = "x-test-assistant";
mock.module(apiDependencyUrl("@louez/auth"), {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@srf.test` } } : null;
        },
      },
    },
  },
});
// The invoice PDF imports "server-only", which throws outside Next.
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    return specifier === "server-only"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context);
  },
});
mock.module("@/lib/referral/rewards", {
  namedExports: { clawbackReferrerRewardForQualifyingPayment: async () => {} },
});

closeNetworkForSuite();

const OWNER = "srf_owner_user_00001";
const STORE = "srf_store_a_00000001";
const OTHER_STORE = "srf_store_b_00000001";
const CUSTOMER = "srf_customer_0000001";
const ACCOUNT = "acct_srf_procedure";
const SETTINGS = {
  reservationMode: "payment",
  minRentalMinutes: 60,
  maxRentalMinutes: null,
  advanceNoticeMinutes: 0,
  turnoverBufferMinutes: 0,
  currency: "EUR",
} as const;

// The MCP client, as the MCP package resolves it: the app does not depend on it.
const mcpClientPath = createRequire(here.resolve("@louez/mcp/http")).resolve(
  "@modelcontextprotocol/client",
);
type Json = Record<string, unknown>;
/** What this suite reads of a tool's result. */
type ToolResult = {
  isError?: boolean;
  content: unknown;
  structuredContent?: unknown;
};
/** The client of the MCP SDK, as far as this suite uses it. */
type McpClientModule = {
  Client: new (info: { name: string; version: string }) => {
    connect(transport: unknown): Promise<void>;
    callTool(call: { name: string; arguments: Json }): Promise<ToolResult>;
    close(): Promise<void>;
  };
  StreamableHTTPClientTransport: new (
    url: URL,
    options: {
      requestInit: { headers: Record<string, string> };
      fetch: (url: string | URL, init?: RequestInit) => Promise<Response>;
    },
  ) => unknown;
};
const loadMcpClient = (): Promise<McpClientModule> =>
  import(pathToFileURL(mcpClientPath).href) as Promise<McpClientModule>;
type Behaviour = "ok" | "timeout_before" | "lost_after" | { refuse: string };

/** Stripe, as far as a refund goes, with its idempotency. */
function fakeStripe() {
  const charges = new Map<
    string,
    { currency: string; captured: number; refunds: ProviderRefund[] }
  >();
  const keys = new Map<string, string>();
  const creates: string[] = [];
  const behaviours: Behaviour[] = [];
  const failures = { list: 0 };
  /** The status Stripe gives the refunds it makes: `pending` for a card that refunds later. */
  const makes = { status: "succeeded" };
  /** Every call that reads Stripe, besides `creates`. */
  const reads = { charge: 0, list: 0, balance: 0 };
  /**
   * The store's balance as Stripe tells it, with who asked for it; an error when it cannot
   * be read. `during` runs while Stripe answers a read.
   */
  const balances: {
    answer: ConnectedBalance | Error;
    asked: Array<{ accountId: string; currency: string }>;
    during?: () => Promise<void>;
  } = {
    answer: { availableMinor: 50_000, platformAdvancesNegativeBalance: false },
    asked: [],
  };
  let sequence = 0;
  const moved = (refunds: ProviderRefund[]) =>
    refunds.filter((r) => r.status !== "failed").reduce((sum, r) => sum + r.amount, 0);
  const port: StripeRefundPort = {
    async readCharge(_accountId, chargeId) {
      reads.charge++;
      const charge = charges.get(chargeId);
      if (!charge) throw new Error(`No such charge: ${chargeId}`);
      return {
        chargeId,
        amountCapturedMinor: charge.captured,
        amountRefundedMinor: moved(charge.refunds),
        currency: charge.currency,
        card: { brand: "visa", last4: "4242" },
      };
    },
    async createRefund(request, key): Promise<RefundAnswer> {
      creates.push(key);
      const charge = charges.get(request.chargeId);
      if (!charge) throw new Error("no charge");
      const stored = keys.get(key);
      if (stored) {
        const refund = charge.refunds.find((r) => r.id === stored);
        if (refund) return { kind: "created", refund };
      }
      const behaviour = behaviours.shift() ?? "ok";
      if (behaviour === "timeout_before") {
        return { kind: "indeterminate", replayed: false, message: "timeout" };
      }
      if (typeof behaviour === "object") {
        return { kind: "refused", code: behaviour.refuse, message: `Refused: ${behaviour.refuse}` };
      }
      const refund: ProviderRefund = {
        id: `re_srf_${++sequence}`,
        amount: request.amountMinor,
        created: Math.floor(Date.now() / 1000),
        status: makes.status,
        currency: charge.currency,
        failureReason: null,
        operationId: request.operationId,
      };
      charge.refunds.unshift(refund);
      keys.set(key, refund.id);
      if (behaviour === "lost_after") {
        return { kind: "indeterminate", replayed: false, message: "timeout" };
      }
      return { kind: "created", refund };
    },
    async listChargeRefunds({ chargeId }) {
      reads.list++;
      if (failures.list > 0) {
        failures.list--;
        throw new Error("Stripe could not be listed");
      }
      return { refunds: charges.get(chargeId)?.refunds ?? [], hasMore: false };
    },
    async readBalance(accountId, currency) {
      reads.balance++;
      balances.asked.push({ accountId, currency });
      const answer = balances.answer;
      await balances.during?.();
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  /** Every call this Stripe was made, so far. */
  const calls = () => creates.length + reads.charge + reads.list + reads.balance;
  /** Stripe settles a refund it held: it now states `status`. */
  const settle = (chargeId: string, refundId: string, status: string) => {
    const charge = charges.get(chargeId);
    const at = charge?.refunds.findIndex((refund) => refund.id === refundId) ?? -1;
    const refund = charge?.refunds[at];
    if (!charge || !refund) throw new Error(`No such refund: ${refundId}`);
    charge.refunds[at] = { ...refund, status };
  };
  return { port, charges, creates, behaviours, failures, makes, settle, calls, reads, balances };
}

describe(
  "an agent refunds a payment taken online, through MCP and REST (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orm: typeof import("drizzle-orm");
    let apiKeys: typeof import("@louez/api/services");
    let mcpCall: (authorization: string, name: string, args: object) => Promise<ToolResult>;
    let openApi: (
      method: string,
      path: string,
      body: object | null,
      headers: Record<string, string>,
    ) => Promise<Response>;
    let rpc: (
      user: string,
      path: string,
      input: object,
      headers?: Record<string, string>,
    ) => Promise<unknown>;
    let balanceLockName: (account: { accountId: string; currency: string }) => string;
    const stripe = fakeStripe();
    /** Runs between the checks a person approved and the operation's record. */
    const hooks: { beforeRequest?: (tx: Transaction) => Promise<void> } = {};
    /**
     * The account lock's run under way: the database on the lock's connection while it
     * runs, and what each read of the account's refunds in flight ran on.
     */
    const lockRun: { lockedDb: DatabaseOnConnection | null; inFlightReadOn: string[] } = {
      lockedDb: null,
      inFlightReadOn: [],
    };
    let counter = 0;

    before(async () => {
      database = await createTestDatabase("stripe_refund_procedure");
      louezDb = await import("@louez/db");
      orm = await import("drizzle-orm");
      apiKeys = await import("@louez/api/services");
      const { createStripeRefundsPort } = await import("./stripe-refunds-port");
      const { createStripeRefundEffectSenders, refundBalanceLockName } =
        await import("@/lib/reservations/stripe-refund");
      balanceLockName = refundBalanceLockName;
      const deps = { database: louezDb.db, stripe: stripe.port, dispatchEffects: () => {} };
      const { createMemoryStorage } = await import("@louez/api/platform/memory-storage");
      const { createTestNewStores } = await import("@louez/api/platform/test-new-stores");
      const { createTestUrls } = await import("@louez/api/platform/test-urls");
      const ports = {
        planFeatures: async () => ({ apiAccess: true }),
        runReservationEffects: async () => {},
        insurance: { createContract: async () => null, cancelContract: async () => {} },
        newStores: createTestNewStores(),
        dispatchEffects: () => {},
        storage: createMemoryStorage(),
        urls: createTestUrls(),
        afterCommit: () => {},
        stripeRefunds: ((port: StripeRefundsPort): StripeRefundsPort => ({
          ...port,
          request: async (tx, request) => {
            await hooks.beforeRequest?.(tx);
            return port.request(tx, request);
          },
          aloneOnAccount: (account, run) =>
            port.aloneOnAccount(account, async (lockedDb) => {
              lockRun.lockedDb = lockedDb;
              try {
                return await run(lockedDb);
              } finally {
                lockRun.lockedDb = null;
              }
            }),
          accountInFlight: (executor, account) => {
            lockRun.inFlightReadOn.push(
              executor === lockRun.lockedDb ? "lock" : executor === louezDb.db ? "pool" : "other",
            );
            return port.accountInFlight(executor, account);
          },
        }))(
          createStripeRefundsPort({
            ...deps,
            // A lock another refund holds is waited for two seconds here, not ten.
            balanceLockSeconds: 2,
            senders: async () =>
              createStripeRefundEffectSenders(
                deps,
              ) as unknown as import("@louez/api/platform/effects").ApiEffectSenders,
          }),
        ),
      };
      const { appRouter } = await import("@louez/api/router");
      const { createExposure } = await import("@louez/api/platform/exposure");
      const { handleMcpRequest } = await import("@louez/mcp/http");
      const { Client, StreamableHTTPClientTransport } = await loadMcpClient();
      const exposure = createExposure(appRouter);
      const { createApiReference, createOpenApiHandler, handleOpenApiRequest } =
        await import("@louez/api/platform/openapi");
      const openApiHandler = createOpenApiHandler(exposure.router);
      const reference = createApiReference(exposure.router);
      openApi = async (method, path, body, headers) =>
        (await handleOpenApiRequest(
          openApiHandler,
          new Request(
            `http://louez.test/api/v1${path}`,
            body
              ? {
                  method,
                  headers: { "content-type": "application/json", ...headers },
                  body: JSON.stringify(body),
                }
              : { method, headers },
          ),
          { ports, reference },
        )) ?? new Response(null, { status: 404 });
      const httpOptions = { ports, procedures: exposure.procedures };
      mcpCall = async (authorization, name, args) => {
        const mcp = new Client({ name: "test", version: "0.0.0" });
        await mcp.connect(
          new StreamableHTTPClientTransport(new URL("http://louez.test/api/mcp"), {
            requestInit: { headers: { authorization } },
            fetch: (url: string | URL, init?: RequestInit) =>
              handleMcpRequest(new Request(url, init), httpOptions),
          }),
        );
        try {
          return await mcp.callTool({ name, arguments: args as Json });
        } finally {
          await mcp.close();
        }
      };
      const { RPCHandler } = await import("@orpc/server/fetch");
      const { createORPCClient } = await import("@orpc/client");
      const { RPCLink } = await import("@orpc/client/fetch");
      const rpcHandler = new RPCHandler(appRouter);
      rpc = (user, path, input, extra = {}) => {
        const client = createORPCClient<
          Record<string, Record<string, Record<string, (input: object) => Promise<unknown>>>>
        >(
          new RPCLink({
            url: "http://louez.test/api/rpc",
            headers: { [SESSION_HEADER]: user, cookie: `louez_active_store=${STORE}`, ...extra },
            fetch: async (request) => {
              const { response } = await rpcHandler.handle(request, {
                prefix: "/api/rpc",
                context: {
                  headers: request.headers,
                  transport: "rpc",
                  ports,
                  receipt: {},
                  ...(request.headers.get(ASSISTANT_HEADER) ? { assistant: true } : {}),
                },
              });
              return response ?? new Response(null, { status: 404 });
            },
          }),
        );
        const [a, b, c] = path.split(".") as [string, string, string];
        return client[a][b][c](input);
      };

      await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@srf.test" });
      await louezDb.db.insert(louezDb.stores).values([
        {
          id: STORE,
          userId: OWNER,
          name: "Refunds store",
          slug: "srf-store-a",
          settings: SETTINGS,
          stripeAccountId: ACCOUNT,
        },
        { id: OTHER_STORE, userId: OWNER, name: "Other store", slug: "srf-store-b" },
      ]);
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
      ]);
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "ada@srf.test",
        firstName: "Ada",
        lastName: "Lovelace",
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(() => {
      stripe.creates.length = 0;
      stripe.behaviours.length = 0;
      stripe.makes.status = "succeeded";
      hooks.beforeRequest = undefined;
    });

    type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
    const WRITE: Permissions = {
      reservations: "read",
      products: "read",
      customers: "read",
      categories: "read",
      payments: "write",
      analytics: "read",
      settings: "read",
    };
    async function key(permissions: Permissions = WRITE) {
      const created = await apiKeys.createApiKey({
        db: louezDb.db,
        storeId: STORE,
        userId: OWNER,
        name: "Refunds agent",
        permissions,
      });
      return `Bearer ${created.key}`;
    }

    /**
     * A reservation with a payment taken online of `minor`, and its charge at the fake, on
     * the store's Stripe account or `accountId`.
     */
    async function onlinePayment(
      options: {
        currency?: string;
        minor?: number;
        method?: "stripe" | "cash";
        storeId?: string;
        accountId?: string;
      } = {},
    ) {
      counter += 1;
      const currency = options.currency ?? "EUR";
      const minor = options.minor ?? 12_000;
      const reservationId = `srf_res_${String(counter).padStart(13, "0")}`;
      const paymentId = `srf_pay_${String(counter).padStart(13, "0")}`;
      const chargeId = `ch_srf_${counter}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: options.storeId ?? STORE,
        customerId: CUSTOMER,
        number: `2031-${String(counter).padStart(4, "0")}`,
        status: "confirmed",
        currency,
        startDate: new Date("2031-06-01T09:00:00Z"),
        endDate: new Date("2031-06-03T09:00:00Z"),
        subtotalAmount: "120.00",
        depositAmount: "0.00",
        totalAmount: "120.00",
      });
      const zeroDecimal = currency === "JPY";
      await louezDb.db.insert(louezDb.payments).values({
        id: paymentId,
        reservationId,
        amount: zeroDecimal ? String(minor) : (minor / 100).toFixed(2),
        type: "rental",
        method: options.method ?? "stripe",
        status: "completed",
        stripePaymentIntentId: `pi_srf_${counter}`,
        stripeChargeId: chargeId,
        stripeAccountId: options.accountId ?? ACCOUNT,
        currency,
        grossMinor: minor,
        paidAt: new Date("2031-05-20T10:00:00Z"),
      });
      stripe.charges.set(chargeId, { currency, captured: minor, refunds: [] });
      return { reservationId, paymentId, chargeId, accountId: options.accountId ?? ACCOUNT };
    }

    const textOf = (result: ToolResult) =>
      (result.content as Array<{ type: string; text?: string }>)
        .map((b) => b.text ?? "")
        .join("\n");
    const errorOf = (result: ToolResult) =>
      (result.structuredContent as { error?: { code?: string; details?: Json } } | undefined)
        ?.error;
    function answer(result: ToolResult) {
      assert.notEqual(result.isError, true, textOf(result));
      return result.structuredContent as {
        refund: {
          id: string;
          status: string;
          detail: string | null;
          amount: string;
          currency: string;
          failure: Json | null;
        };
      };
    }
    function approvalOf(result: ToolResult) {
      const error = errorOf(result);
      assert.equal(error?.code, "APPROVAL_REQUIRED", textOf(result));
      const id = (error?.details?.approval as { id?: string } | undefined)?.id;
      assert.ok(id);
      return id;
    }
    const approvalRow = async (id: string) => {
      const [row] = await louezDb.db
        .select()
        .from(louezDb.apiHandoffs)
        .where(orm.eq(louezDb.apiHandoffs.id, id));
      assert.ok(row);
      return row;
    };
    async function approve(id: string) {
      const row = await approvalRow(id);
      await rpc(OWNER, "dashboard.handoffs.decide", {
        id,
        decision: "approve",
        revision: row.revision,
        shown: row.bindingHash,
        acknowledged: true,
      });
    }
    const approvalsCount = async () =>
      (await louezDb.db.select({ id: louezDb.apiHandoffs.id }).from(louezDb.apiHandoffs)).length;
    const operationsOf = (paymentId: string) =>
      louezDb.db
        .select({
          id: louezDb.paymentRefundOperations.id,
          status: louezDb.paymentRefundOperations.status,
          approvalId: louezDb.paymentRefundOperations.approvalId,
        })
        .from(louezDb.paymentRefundOperations)
        .where(orm.eq(louezDb.paymentRefundOperations.paymentId, paymentId));

    /** The wait the refund's last attempt set is over, as it is 30 seconds later. */
    const waitPassed = (operationId: string) =>
      louezDb.db
        .update(louezDb.paymentRefundOperations)
        .set({ claimedUntil: null })
        .where(orm.eq(louezDb.paymentRefundOperations.id, operationId));

    /** Asks, approves and carries the refund out; answers the carried-out call. */
    async function refunded(authorization: string, args: Json) {
      const id = approvalOf(await mcpCall(authorization, "refund_payment", args));
      await approve(id);
      return {
        id,
        result: await mcpCall(authorization, "refund_payment", { ...args, confirmationToken: id }),
      };
    }

    test("each refusal answers before anything is asked", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const byHand = await onlinePayment({ method: "cash" });
      const elsewhere = await onlinePayment({ storeId: OTHER_STORE });
      const yen = await onlinePayment({ currency: "JPY", minor: 5_000 });
      const before = await approvalsCount();
      for (const [args, code] of [
        [{ paymentId: paid.paymentId, amount: "0" }, "REFUND_AMOUNT_INVALID"],
        [{ paymentId: paid.paymentId, amount: "-5.00" }, "REFUND_AMOUNT_INVALID"],
        [{ paymentId: yen.paymentId, amount: "10.50" }, "REFUND_AMOUNT_INVALID"],
        [{ paymentId: byHand.paymentId, amount: "10.00" }, "REFUND_PAYMENT_TAKEN_BY_HAND"],
        [{ paymentId: elsewhere.paymentId, amount: "10.00" }, "PAYMENT_NOT_FOUND"],
        [{ paymentId: paid.paymentId, amount: "120.01" }, "REFUND_EXCEEDS_REFUNDABLE"],
      ] as const) {
        const result = await mcpCall(authorization, "refund_payment", args);
        assert.equal(errorOf(result)?.code, code, JSON.stringify(args));
      }
      const unknown = await mcpCall(authorization, "refund_payment", {
        paymentId: paid.paymentId,
        amount: "10.00",
        notifyCustomer: true,
      });
      assert.equal(unknown.isError, true);
      assert.equal(await approvalsCount(), before);
      assert.deepEqual(stripe.creates, []);
    });

    /** An RPC error's code, as the dashboard reads it. */
    const rpcCode = (error: unknown) =>
      (error as { data?: { code?: string } } | undefined)?.data?.code;
    const rpcRefusal = (code: string) => (error: unknown) => rpcCode(error) === code;
    type RefundAnswer = {
      refund: { id: string; status: string; amount: string };
      paymentId: string;
    };

    test("an archived reservation's payment is refunded through no transport, even with an approval given before; nothing is asked of Stripe", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const args = { paymentId: paid.paymentId, amount: "40.00" };
      const id = approvalOf(await mcpCall(authorization, "refund_payment", args));
      await approve(id);
      await louezDb.db
        .update(louezDb.reservations)
        .set({ status: "completed", archivedAt: new Date() })
        .where(orm.eq(louezDb.reservations.id, paid.reservationId));
      const before = await approvalsCount();

      for (const call of [args, { ...args, confirmationToken: id }]) {
        const result = await mcpCall(authorization, "refund_payment", call);
        assert.equal(errorOf(result)?.code, "RESERVATION_ARCHIVED", textOf(result));
      }
      await assert.rejects(
        rpc(OWNER, "dashboard.payments.refund", args),
        rpcRefusal("RESERVATION_ARCHIVED"),
      );
      await assert.rejects(
        rpc(OWNER, "dashboard.payments.previewRefund", { paymentId: paid.paymentId }),
        rpcRefusal("RESERVATION_ARCHIVED"),
      );
      assert.equal(await approvalsCount(), before, "nothing asked");
      assert.deepEqual(await operationsOf(paid.paymentId), []);
      assert.deepEqual(stripe.creates, []);
    });

    test("a session refunds without an approval; the assistant acting for it and a key are asked one", async () => {
      const paid = await onlinePayment();
      const before = await approvalsCount();
      await assert.rejects(
        rpc(
          OWNER,
          "dashboard.payments.refund",
          { paymentId: paid.paymentId, amount: "10.00" },
          { [ASSISTANT_HEADER]: "1" },
        ),
        rpcRefusal("APPROVAL_REQUIRED"),
      );
      approvalOf(
        await mcpCall(await key(), "refund_payment", {
          paymentId: paid.paymentId,
          amount: "10.00",
        }),
      );
      assert.deepEqual(stripe.creates, []);
      assert.equal(await approvalsCount(), before + 2);

      const done = (await rpc(OWNER, "dashboard.payments.refund", {
        paymentId: paid.paymentId,
        amount: "10.00",
        reason: "duplicate",
        notes: "Paid twice at the counter",
      })) as RefundAnswer;
      assert.equal(done.refund.status, "succeeded");
      assert.equal(done.refund.amount, "10.00");
      // No approval asked or used: the person's click is their consent.
      assert.equal(await approvalsCount(), before + 2);
      const [operation] = await louezDb.db
        .select({
          approvalId: louezDb.paymentRefundOperations.approvalId,
          requestedBy: louezDb.paymentRefundOperations.requestedByUserId,
          reason: louezDb.paymentRefundOperations.reason,
          notes: louezDb.paymentRefundOperations.notes,
        })
        .from(louezDb.paymentRefundOperations)
        .where(orm.eq(louezDb.paymentRefundOperations.paymentId, paid.paymentId));
      assert.deepEqual(operation, {
        approvalId: null,
        requestedBy: OWNER,
        reason: "duplicate",
        notes: "Paid twice at the counter",
      });
      assert.equal(stripe.creates.length, 1);
    });

    test("the same attempt sent twice from the dashboard gives one refund", async () => {
      const paid = await onlinePayment();
      const input = { paymentId: paid.paymentId, amount: "30.00" };
      const attempt = { "idempotency-key": `attempt-${paid.paymentId}` };
      const first = (await rpc(OWNER, "dashboard.payments.refund", input, attempt)) as RefundAnswer;
      const again = (await rpc(OWNER, "dashboard.payments.refund", input, attempt)) as RefundAnswer;
      assert.equal(again.refund.id, first.refund.id);
      assert.equal((await operationsOf(paid.paymentId)).length, 1);
      assert.equal(stripe.creates.length, 1);

      // The same key with other values is refused; another key is another request.
      await assert.rejects(
        rpc(OWNER, "dashboard.payments.refund", { ...input, amount: "31.00" }, attempt),
        rpcRefusal("IDEMPOTENCY_KEY_REUSED"),
      );
      await assert.rejects(
        rpc(OWNER, "dashboard.payments.refund", input, { "idempotency-key": "another" }),
        rpcRefusal("REFUND_REPEAT_UNCONFIRMED"),
      );
      assert.equal((await operationsOf(paid.paymentId)).length, 1);
    });

    test("from the dashboard, a refund with no known outcome stops any other on the payment; one Stripe holds pending does not", async () => {
      const paid = await onlinePayment();
      const refund = (amount: string, extra: object = {}) =>
        rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount, ...extra });
      // Stripe does not answer: the refund is asked, not known.
      stripe.behaviours.push("timeout_before");
      const first = (await refund("10.00")) as RefundAnswer;
      assert.equal(first.refund.status, "pending");
      assert.deepEqual(
        (await operationsOf(paid.paymentId)).map((operation) => operation.status),
        ["requested"],
      );
      // Any other refund of the payment, from any session, confirmed or not.
      await assert.rejects(refund("20.00"), rpcRefusal("REFUND_ALREADY_IN_PROGRESS"));
      await assert.rejects(
        refund("10.00", { confirmRepeat: true }),
        rpcRefusal("REFUND_ALREADY_IN_PROGRESS"),
      );
      // A key keeps its own flow: a person's approval, as before.
      approvalOf(
        await mcpCall(await key(), "refund_payment", { paymentId: paid.paymentId, amount: "5.00" }),
      );
      assert.equal((await operationsOf(paid.paymentId)).length, 1);

      // Stripe makes it and holds it pending: made, for Louez.
      stripe.makes.status = "pending";
      await waitPassed(first.refund.id);
      const read = (await rpc(OWNER, "dashboard.payments.getRefund", {
        paymentId: paid.paymentId,
        refundId: first.refund.id,
      })) as RefundAnswer & { refund: { detail: string | null } };
      assert.equal(read.refund.detail, "processing");
      const other = (await refund("20.00")) as RefundAnswer;
      assert.equal(other.refund.amount, "20.00");
    });

    test("from the dashboard, the same amount again within 10 minutes is refused until confirmed; another amount, or after a failure, is not", async () => {
      const paid = await onlinePayment();
      const refund = (amount: string, extra: object = {}) =>
        rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount, ...extra });
      const first = (await refund("10.00")) as RefundAnswer;
      assert.equal(first.refund.status, "succeeded");

      // A lost answer followed by a retry, from any tab or person: asked first.
      let refusal: unknown;
      await refund("10.00").catch((error: unknown) => {
        refusal = error;
      });
      assert.equal(rpcCode(refusal), "REFUND_REPEAT_UNCONFIRMED");
      const details = (refusal as { data?: { details?: Record<string, unknown> } }).data?.details;
      assert.equal(details?.amount, "10.00");
      assert.equal(details?.currency, "EUR");
      assert.equal(details?.by, "owner@srf.test");
      assert.ok(Date.now() - Date.parse(String(details?.refundedAt)) < 10 * 60_000);
      assert.equal((await operationsOf(paid.paymentId)).length, 1);

      // A key and the assistant are asked a person's approval, confirmRepeat or not.
      approvalOf(
        await mcpCall(await key(), "refund_payment", {
          paymentId: paid.paymentId,
          amount: "10.00",
          confirmRepeat: true,
        }),
      );
      await assert.rejects(
        rpc(
          OWNER,
          "dashboard.payments.refund",
          { paymentId: paid.paymentId, amount: "10.00", confirmRepeat: true },
          { [ASSISTANT_HEADER]: "1" },
        ),
        rpcRefusal("APPROVAL_REQUIRED"),
      );
      assert.equal((await operationsOf(paid.paymentId)).length, 1);

      // Confirmed from the dashboard: refunded again.
      const again = (await refund("10.00", { confirmRepeat: true })) as RefundAnswer;
      assert.equal(again.refund.status, "succeeded");
      // Another amount is another refund.
      assert.equal(((await refund("15.00")) as RefundAnswer).refund.status, "succeeded");
      assert.equal((await operationsOf(paid.paymentId)).length, 3);

      // A refund that failed gave nothing back: the same amount is not asked again.
      const other = await onlinePayment();
      stripe.behaviours.push({ refuse: "balance_insufficient" });
      const failed = (await rpc(OWNER, "dashboard.payments.refund", {
        paymentId: other.paymentId,
        amount: "10.00",
      })) as RefundAnswer;
      assert.equal(failed.refund.status, "failed");
      const retried = (await rpc(OWNER, "dashboard.payments.refund", {
        paymentId: other.paymentId,
        amount: "10.00",
      })) as RefundAnswer;
      assert.equal(retried.refund.status, "succeeded");

      // A refund of the same amount older than 10 minutes asks nothing.
      await louezDb.db
        .update(louezDb.paymentRefundOperations)
        .set({ createdAt: new Date(Date.now() - 11 * 60_000) })
        .where(orm.eq(louezDb.paymentRefundOperations.paymentId, paid.paymentId));
      assert.equal(((await refund("10.00")) as RefundAnswer).refund.status, "succeeded");
    });

    test("two sessions refunding the same payment at once: the second waits for the first's lock, then is refused; one refund", async () => {
      // A payment with no refund yet: nothing for the guard to lock but the reservation.
      const paid = await onlinePayment();
      assert.deepEqual(await operationsOf(paid.paymentId), []);
      const MEMBER = "srf_member_race_0001";
      await louezDb.db.insert(louezDb.users).values({ id: MEMBER, email: "racer@srf.test" });
      await louezDb.db
        .insert(louezDb.storeMembers)
        .values({ storeId: STORE, userId: MEMBER, role: "member" });
      const input = { paymentId: paid.paymentId, amount: "40.00" };

      // The first is held inside the reservation's lock, past the guard and the checks.
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let entered = () => {};
      const inside = new Promise<void>((resolve) => {
        entered = resolve;
      });
      hooks.beforeRequest = async () => {
        hooks.beforeRequest = undefined;
        entered();
        await released;
      };
      const first = rpc(OWNER, "dashboard.payments.refund", input);
      await inside;
      // The second starts and waits on that lock, before its own guard.
      const second = rpc(MEMBER, "dashboard.payments.refund", input);
      const watcher = await database.connect();
      try {
        await waitForLockWaits(watcher, database.name, 1);
      } finally {
        await watcher.end();
      }
      release();

      const [done, refused] = await Promise.allSettled([first, second]);
      assert.equal(done?.status, "fulfilled");
      assert.equal(refused?.status, "rejected");
      const code = refused?.status === "rejected" ? rpcCode(refused.reason) : null;
      assert.ok(
        code === "REFUND_ALREADY_IN_PROGRESS" || code === "REFUND_REPEAT_UNCONFIRMED",
        String(code),
      );
      assert.equal((await operationsOf(paid.paymentId)).length, 1);
      assert.equal(stripe.creates.length, 1);
    });

    test("a key's refund keeps its approval, whatever the dashboard refunded just before", async () => {
      const paid = await onlinePayment();
      await rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "10.00" });
      const { result } = await refunded(await key(), {
        paymentId: paid.paymentId,
        amount: "10.00",
      });
      assert.equal(answer(result).refund.status, "succeeded");
      assert.equal((await operationsOf(paid.paymentId)).length, 2);
    });

    test("from the dashboard, a member who records refunds may refund; anyone else is refused", async () => {
      const paid = await onlinePayment();
      const MEMBER = "srf_member_user_0001";
      const STRANGER = "srf_other_user_00001";
      await louezDb.db.insert(louezDb.users).values([
        { id: MEMBER, email: "member@srf.test" },
        { id: STRANGER, email: "stranger@srf.test" },
      ]);
      await louezDb.db.insert(louezDb.storeMembers).values({
        storeId: STORE,
        userId: MEMBER,
        role: "member",
      });
      const { appRouter } = await import("@louez/api/router");
      const scopeOf = (procedure: { "~orpc": { meta: { scope?: unknown } } }) =>
        procedure["~orpc"].meta.scope;
      // The right of a refund given by hand, whatever the roles become.
      assert.deepEqual(
        scopeOf(appRouter.dashboard.payments.refund),
        scopeOf(appRouter.dashboard.payments.recordRefund),
      );

      const done = (await rpc(MEMBER, "dashboard.payments.refund", {
        paymentId: paid.paymentId,
        amount: "5.00",
      })) as RefundAnswer;
      assert.equal(done.refund.status, "succeeded");
      await assert.rejects(
        rpc(STRANGER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "5.00" }),
        rpcRefusal("NO_STORE_ACCESS"),
      );
      await assert.rejects(
        rpc(STRANGER, "dashboard.payments.previewRefund", { paymentId: paid.paymentId }),
        rpcRefusal("NO_STORE_ACCESS"),
      );
      const readOnly = await key({ ...WRITE, payments: "read" });
      const refused = await mcpCall(readOnly, "refund_payment", {
        paymentId: paid.paymentId,
        amount: "5.00",
      });
      assert.equal(errorOf(refused)?.code, "PERMISSION_DENIED");
      assert.equal((await operationsOf(paid.paymentId)).length, 1);
    });

    test("a demo store refuses the refund and its preview, from its own visitor's session too", async () => {
      const DEMO = "srf_store_demo_00001";
      await louezDb.db.insert(louezDb.stores).values({
        id: DEMO,
        userId: OWNER,
        name: "Demo store",
        slug: "srf-store-demo",
        settings: SETTINGS,
        stripeAccountId: ACCOUNT,
        demoVertical: "ski",
      });
      await louezDb.db
        .insert(louezDb.storeMembers)
        .values({ storeId: DEMO, userId: OWNER, role: "owner" });
      const paid = await onlinePayment({ storeId: DEMO });
      const onDemo = { "louez-store": DEMO };
      await assert.rejects(
        rpc(
          OWNER,
          "dashboard.payments.refund",
          { paymentId: paid.paymentId, amount: "5.00" },
          onDemo,
        ),
        rpcRefusal("DEMO_STORE_REFUSED"),
      );
      await assert.rejects(
        rpc(OWNER, "dashboard.payments.previewRefund", { paymentId: paid.paymentId }, onDemo),
        rpcRefusal("DEMO_STORE_REFUSED"),
      );
      assert.deepEqual(await operationsOf(paid.paymentId), []);
      assert.deepEqual(stripe.creates, []);
    });

    test("the dialog's preview: what was paid and refunded, the card, without the reservation's lock", async () => {
      const paid = await onlinePayment();
      type Preview = {
        currency: string;
        paid: string;
        refunded: string;
        inFlight: string;
        refundable: string;
        number: string;
        type: string;
        card: { brand: string; last4: string } | null;
        creditNote: boolean;
        stripeBalance: {
          available: string | null;
          platformAdvancesNegativeBalance: boolean;
          withheld: boolean;
        } | null;
      };
      const preview = (headers: Record<string, string> = {}) =>
        rpc(
          OWNER,
          "dashboard.payments.previewRefund",
          { paymentId: paid.paymentId },
          headers,
        ) as Promise<Preview>;
      const first = await preview();
      assert.match(first.number, /^2031-\d{4}$/);
      assert.deepEqual(
        { ...first, number: "" },
        {
          paymentId: paid.paymentId,
          reservationId: paid.reservationId,
          number: "",
          type: "rental",
          paidAt: "2031-05-20T10:00:00.000Z",
          currency: "EUR",
          paid: "120.00",
          refunded: "0.00",
          inFlight: "0.00",
          refundable: "120.00",
          card: { brand: "visa", last4: "4242" },
          // The store issues no invoices here.
          creditNote: false,
          stripeBalance: {
            available: "500.00",
            platformAdvancesNegativeBalance: false,
            withheld: false,
          },
        },
      );
      await rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "45.00" });
      const after = await preview();
      assert.equal(after.paid, "120.00", "what the payment took, not what it keeps");
      assert.equal(after.refunded, "45.00");
      assert.equal(after.refundable, "75.00");

      // Read without a lock: it answers while another transaction holds the reservation.
      const holder = await database.connect();
      try {
        await holder.beginTransaction();
        await holder.query("SELECT id FROM `reservations` WHERE id = ? FOR UPDATE", [
          paid.reservationId,
        ]);
        const timeout = new Promise<"waited">((resolve) =>
          setTimeout(() => resolve("waited"), 5_000),
        );
        const raced = await Promise.race([preview().then(() => "answered" as const), timeout]);
        assert.equal(raced, "answered");
      } finally {
        await holder.rollback();
        await holder.end();
      }

      // Refused as the refund would be, by the refund's own codes.
      await louezDb.db.insert(louezDb.paymentDisputes).values({
        id: `dp_srf_${paid.paymentId}`,
        paymentId: paid.paymentId,
        reservationId: paid.reservationId,
        amountMinor: 7_500,
        currency: "EUR",
        status: "open",
        stripeStatus: "needs_response",
      });
      await assert.rejects(preview(), rpcRefusal("PAYMENT_DISPUTED"));
      const byHand = await onlinePayment({ method: "cash" });
      await assert.rejects(
        rpc(OWNER, "dashboard.payments.previewRefund", { paymentId: byHand.paymentId }),
        rpcRefusal("REFUND_PAYMENT_TAKEN_BY_HAND"),
      );
    });

    test("the dialog's preview gives the store's Stripe account and balance in the payment's currency, and never waits on them", async () => {
      const accountId = `acct_srf_preview_${++counter}`;
      const paid = await onlinePayment({ accountId });
      const balanceOf = async () =>
        (
          (await rpc(OWNER, "dashboard.payments.previewRefund", {
            paymentId: paid.paymentId,
          })) as { stripeBalance: unknown; refundable: string }
        ).stripeBalance;
      try {
        // Read on the account the payment was taken on, in the payment's currency.
        stripe.balances.asked.length = 0;
        stripe.balances.answer = { availableMinor: 3_000, platformAdvancesNegativeBalance: false };
        assert.deepEqual(await balanceOf(), {
          available: "30.00",
          platformAdvancesNegativeBalance: false,
          withheld: false,
        });
        assert.deepEqual(stripe.balances.asked, [{ accountId, currency: "EUR" }]);

        // Nothing in that currency, and a balance the account already owes Stripe.
        stripe.balances.answer = { availableMinor: 0, platformAdvancesNegativeBalance: false };
        assert.deepEqual(await balanceOf(), {
          available: "0.00",
          platformAdvancesNegativeBalance: false,
          withheld: false,
        });
        stripe.balances.answer = { availableMinor: -2_050, platformAdvancesNegativeBalance: true };
        assert.deepEqual(await balanceOf(), {
          available: "-20.50",
          platformAdvancesNegativeBalance: true,
          withheld: false,
        });

        // The balance not told, beside the account told: the dialog holds an account the
        // platform covers to it.
        stripe.balances.answer = { availableMinor: null, platformAdvancesNegativeBalance: true };
        assert.deepEqual(await balanceOf(), {
          available: null,
          platformAdvancesNegativeBalance: true,
          withheld: false,
        });

        // Stripe cannot tell the account (a timeout, a permission): the dialog opens without it.
        stripe.balances.answer = new Error("Request aborted due to timeout");
        const without = (await rpc(OWNER, "dashboard.payments.previewRefund", {
          paymentId: paid.paymentId,
        })) as { stripeBalance: unknown; refundable: string };
        assert.equal(without.stripeBalance, null);
        assert.equal(without.refundable, "120.00");

        // A refund reads them once, before anything is asked; a Standard account's goes
        // past its balance, or with it untold.
        stripe.balances.answer = { availableMinor: null, platformAdvancesNegativeBalance: false };
        const read = stripe.reads.balance;
        const refunded = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: paid.paymentId,
          amount: "100.00",
        })) as { refund: { status: string } };
        assert.equal(refunded.refund.status, "succeeded");
        assert.equal(stripe.reads.balance, read + 1);
        stripe.balances.answer = { availableMinor: 0, platformAdvancesNegativeBalance: false };
        const rest = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: paid.paymentId,
          amount: "20.00",
        })) as { refund: { status: string } };
        assert.equal(rest.refund.status, "succeeded");
      } finally {
        stripe.balances.answer = { availableMinor: 50_000, platformAdvancesNegativeBalance: false };
      }
    });

    /** An RPC refusal's code and facts, as the dashboard reads them. */
    const rpcRefusalOf = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (error) {
        const data = (error as { data?: { code?: string; retryable?: boolean; details?: Json } })
          .data;
        return { code: data?.code, retryable: data?.retryable, details: data?.details };
      }
      assert.fail("the call was not refused");
    };
    /**
     * A Stripe account of one test alone: the refunds other tests leave open on the store's
     * account stay out of what its balance covers, and out of its lock.
     */
    const freshAccount = () => `acct_srf_cover_${++counter}`;
    /** A store whose negative balance the platform would advance, holding `availableMinor`. */
    const coveredHolding = (availableMinor: number | null): ConnectedBalance => ({
      availableMinor,
      platformAdvancesNegativeBalance: true,
    });
    const STANDARD_BALANCE: ConnectedBalance = {
      availableMinor: 50_000,
      platformAdvancesNegativeBalance: false,
    };

    test("an account another store shares, whose settings the member does not manage: never its balance, in the preview or the refusal; the refund is still held to it", async () => {
      const accountId = freshAccount();
      const SHARING_STORE = "srf_store_c_00000001";
      const SHARING_OWNER = "srf_sharer_user_0001";
      const { db } = louezDb;
      await db.insert(louezDb.users).values({ id: SHARING_OWNER, email: "sharer@srf.test" });
      await db.insert(louezDb.stores).values({
        id: SHARING_STORE,
        userId: SHARING_OWNER,
        name: "Sharing store",
        slug: "srf-store-c",
        stripeAccountId: accountId,
      });
      await db
        .insert(louezDb.storeMembers)
        .values({ storeId: SHARING_STORE, userId: SHARING_OWNER, role: "owner" });
      const paid = await onlinePayment({ accountId });
      const preview = async () =>
        (
          (await rpc(OWNER, "dashboard.payments.previewRefund", {
            paymentId: paid.paymentId,
          })) as { stripeBalance: unknown }
        ).stripeBalance;
      try {
        stripe.balances.answer = coveredHolding(3_000);
        assert.deepEqual(await preview(), {
          available: null,
          platformAdvancesNegativeBalance: true,
          withheld: true,
        });
        // Past the balance: refused as before, without telling it; nothing recorded.
        const refusal = await rpcRefusalOf(
          rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "45.00" }),
        );
        assert.deepEqual(refusal, {
          code: "REFUND_EXCEEDS_AVAILABLE_BALANCE",
          retryable: false,
          details: { available: null, requested: "45.00", currency: "EUR" },
        });
        assert.deepEqual(await operationsOf(paid.paymentId), []);
        // Within it, the store's own payment is refunded.
        const sent = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: paid.paymentId,
          amount: "20.00",
        })) as RefundAnswer;
        assert.equal(sent.refund.status, "succeeded");

        // Once the member manages the other store too, the balance is theirs to see.
        await db
          .insert(louezDb.storeMembers)
          .values({ storeId: SHARING_STORE, userId: OWNER, role: "owner" });
        assert.deepEqual(await preview(), {
          available: "30.00",
          platformAdvancesNegativeBalance: true,
          withheld: false,
        });
      } finally {
        stripe.balances.answer = STANDARD_BALANCE;
        await db
          .delete(louezDb.storeMembers)
          .where(orm.eq(louezDb.storeMembers.storeId, SHARING_STORE));
        await db.delete(louezDb.stores).where(orm.eq(louezDb.stores.id, SHARING_STORE));
        await db.delete(louezDb.users).where(orm.eq(louezDb.users.id, SHARING_OWNER));
      }
    });

    test("an account the platform covers: a refund from the dashboard past its balance is refused, nothing recorded or sent; within it, it goes", async () => {
      const paid = await onlinePayment({ accountId: freshAccount() });
      try {
        stripe.balances.answer = coveredHolding(3_000);
        assert.deepEqual(
          await rpcRefusalOf(
            rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "45.00" }),
          ),
          {
            code: "REFUND_EXCEEDS_AVAILABLE_BALANCE",
            retryable: false,
            details: { available: "30.00", requested: "45.00", currency: "EUR" },
          },
        );
        // An empty or negative balance refuses any amount.
        for (const availableMinor of [0, -2_000]) {
          stripe.balances.answer = coveredHolding(availableMinor);
          assert.equal(
            (
              await rpcRefusalOf(
                rpc(OWNER, "dashboard.payments.refund", {
                  paymentId: paid.paymentId,
                  amount: "0.01",
                }),
              )
            ).code,
            "REFUND_EXCEEDS_AVAILABLE_BALANCE",
          );
        }
        assert.deepEqual(await operationsOf(paid.paymentId), []);
        assert.deepEqual(stripe.creates, []);

        // The balance available, as the dialog offers it: refunded.
        stripe.balances.answer = coveredHolding(3_000);
        const done = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: paid.paymentId,
          amount: "30.00",
        })) as RefundAnswer;
        assert.equal(done.refund.status, "succeeded");
        assert.equal(stripe.creates.length, 1);
      } finally {
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("Stripe does not tell the balance of an account the platform covers, or which account it is: refused, retryable, nothing recorded; a Standard account is refunded without its balance", async () => {
      const paid = await onlinePayment({ accountId: freshAccount() });
      const refund = () =>
        rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "10.00" });
      try {
        for (const told of [coveredHolding(null), new Error("Request aborted due to timeout")]) {
          stripe.balances.answer = told;
          const refusal = await rpcRefusalOf(refund());
          assert.equal(refusal.code, "REFUND_BALANCE_UNAVAILABLE");
          assert.equal(refusal.retryable, true);
        }
        assert.deepEqual(await operationsOf(paid.paymentId), []);
        assert.deepEqual(stripe.creates, []);

        stripe.balances.answer = { availableMinor: null, platformAdvancesNegativeBalance: false };
        assert.equal(((await refund()) as RefundAnswer).refund.status, "succeeded");
      } finally {
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("an agent's refund past the balance is refused before any approval; one approved, past the balance once carried out, is refused without spending it, and is carried out once the balance covers it", async () => {
      const authorization = await key();
      const paid = await onlinePayment({ accountId: freshAccount() });
      const args = { paymentId: paid.paymentId, amount: "45.00" };
      try {
        // Refused before anything is asked.
        stripe.balances.answer = coveredHolding(3_000);
        const before = await approvalsCount();
        const early = await mcpCall(authorization, "refund_payment", args);
        assert.equal(errorOf(early)?.code, "REFUND_EXCEEDS_AVAILABLE_BALANCE", textOf(early));
        assert.deepEqual(errorOf(early)?.details, {
          available: "30.00",
          requested: "45.00",
          currency: "EUR",
        });
        assert.equal(await approvalsCount(), before);

        // Asked and approved while the balance covers it...
        stripe.balances.answer = coveredHolding(50_000);
        const id = approvalOf(await mcpCall(authorization, "refund_payment", args));
        await approve(id);
        // ...which it no longer does, or Stripe does not tell, when it is carried out.
        for (const [told, code] of [
          [coveredHolding(3_000), "REFUND_EXCEEDS_AVAILABLE_BALANCE"],
          [coveredHolding(null), "REFUND_BALANCE_UNAVAILABLE"],
          [new Error("Request aborted due to timeout"), "REFUND_BALANCE_UNAVAILABLE"],
        ] as const) {
          stripe.balances.answer = told;
          const refused = await mcpCall(authorization, "refund_payment", {
            ...args,
            confirmationToken: id,
          });
          assert.equal(errorOf(refused)?.code, code, textOf(refused));
          assert.equal((await approvalRow(id)).status, "approved", "the approval is not spent");
        }
        assert.deepEqual(await operationsOf(paid.paymentId), []);
        assert.deepEqual(stripe.creates, []);

        // The balance covers it again: the same approval carries it out, once.
        stripe.balances.answer = coveredHolding(4_500);
        const done = answer(
          await mcpCall(authorization, "refund_payment", { ...args, confirmationToken: id }),
        );
        assert.equal(done.refund.status, "succeeded");
        assert.deepEqual(
          (await operationsOf(paid.paymentId)).map((o) => [o.status, o.approvalId]),
          [["succeeded", id]],
        );
        assert.equal(stripe.creates.length, 1);
      } finally {
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    /** Until a session waits for a named lock; best effort, the outcome holds either way. */
    const untilWaitingForLock = async () => {
      const deadline = Date.now() + 500;
      while (Date.now() < deadline) {
        const [rows] = await louezDb.db.$client.query(
          "SELECT COUNT(*) AS waiting FROM information_schema.PROCESSLIST WHERE STATE = 'User lock'",
        );
        if (Number((rows as Array<{ waiting?: unknown }>)[0]?.waiting) > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };

    test("two refunds of one Express account on two reservations, 80.00 and 80.00 on 100.00: the second is refused while the first is still being sent", async () => {
      const accountId = freshAccount();
      const first = await onlinePayment({ accountId });
      const second = await onlinePayment({ accountId });
      try {
        stripe.balances.answer = coveredHolding(10_000);
        // Stripe does not answer the first: it stays to be sent, its money not yet off the
        // balance Stripe states.
        stripe.behaviours.push("timeout_before");
        const sent = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: first.paymentId,
          amount: "80.00",
        })) as RefundAnswer;
        assert.equal(sent.refund.status, "pending");
        assert.deepEqual(
          (await operationsOf(first.paymentId)).map((o) => o.status),
          ["requested"],
        );

        assert.deepEqual(
          await rpcRefusalOf(
            rpc(OWNER, "dashboard.payments.refund", {
              paymentId: second.paymentId,
              amount: "80.00",
            }),
          ),
          {
            code: "REFUND_EXCEEDS_AVAILABLE_BALANCE",
            retryable: false,
            details: { available: "20.00", requested: "80.00", currency: "EUR" },
          },
        );
        // The dialog of the other payment counts it too.
        const preview = (await rpc(OWNER, "dashboard.payments.previewRefund", {
          paymentId: second.paymentId,
        })) as { stripeBalance: unknown };
        assert.deepEqual(preview.stripeBalance, {
          available: "20.00",
          platformAdvancesNegativeBalance: true,
          withheld: false,
        });
        // What is left goes.
        const rest = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: second.paymentId,
          amount: "20.00",
        })) as RefundAnswer;
        assert.equal(rest.refund.status, "succeeded");
      } finally {
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("the same two sent at once: the second waits for the first's commit, then counts it", async () => {
      const authorization = await key();
      const accountId = freshAccount();
      const first = await onlinePayment({ accountId });
      const second = await onlinePayment({ accountId });
      try {
        stripe.balances.answer = coveredHolding(10_000);
        stripe.behaviours.push("timeout_before");
        const race: { second?: ReturnType<typeof rpcRefusalOf> } = {};
        // Inside the first's admission, the account's lock held: the second starts.
        hooks.beforeRequest = async () => {
          hooks.beforeRequest = undefined;
          race.second = rpcRefusalOf(
            rpc(OWNER, "dashboard.payments.refund", {
              paymentId: second.paymentId,
              amount: "80.00",
            }),
          );
          await untilWaitingForLock();
        };
        const sent = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: first.paymentId,
          amount: "80.00",
        })) as RefundAnswer;
        assert.equal(sent.refund.status, "pending");
        assert.ok(race.second, "the second refund was sent");
        assert.deepEqual(await race.second, {
          code: "REFUND_EXCEEDS_AVAILABLE_BALANCE",
          retryable: false,
          details: { available: "20.00", requested: "80.00", currency: "EUR" },
        });
        assert.deepEqual(await operationsOf(second.paymentId), []);

        // An agent's refund is counted the same way, before anything is asked.
        const agent = await mcpCall(authorization, "refund_payment", {
          paymentId: second.paymentId,
          amount: "20.01",
        });
        assert.equal(errorOf(agent)?.code, "REFUND_EXCEEDS_AVAILABLE_BALANCE", textOf(agent));
      } finally {
        hooks.beforeRequest = undefined;
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("a refund Stripe made, pending or succeeded, is in its balance and not counted again", async () => {
      try {
        for (const status of ["succeeded", "pending"]) {
          const accountId = freshAccount();
          const first = await onlinePayment({ accountId });
          const second = await onlinePayment({ accountId });
          stripe.makes.status = status;
          stripe.balances.answer = coveredHolding(10_000);
          const made = (await rpc(OWNER, "dashboard.payments.refund", {
            paymentId: first.paymentId,
            amount: "80.00",
          })) as RefundAnswer;
          assert.equal(made.refund.status, status);
          // Stripe's figure once it made the refund.
          stripe.balances.answer = coveredHolding(2_000);
          assert.equal(
            (
              await rpcRefusalOf(
                rpc(OWNER, "dashboard.payments.refund", {
                  paymentId: second.paymentId,
                  amount: "20.01",
                }),
              )
            ).details?.available,
            "20.00",
          );
          const rest = (await rpc(OWNER, "dashboard.payments.refund", {
            paymentId: second.paymentId,
            amount: "20.00",
          })) as RefundAnswer;
          assert.equal(rest.refund.status, status);
        }
      } finally {
        stripe.makes.status = "succeeded";
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("a refund Stripe makes while the next one reads the balance stays counted: 80.00 and 80.00 on 100.00, the second refused", async () => {
      const accountId = freshAccount();
      const first = await onlinePayment({ accountId });
      const second = await onlinePayment({ accountId });
      try {
        stripe.balances.answer = coveredHolding(10_000);
        stripe.behaviours.push("timeout_before");
        await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: first.paymentId,
          amount: "80.00",
        });
        const [operation] = await operationsOf(first.paymentId);
        assert.equal(operation?.status, "requested");
        // The second reads the account before its lock, then, under it, the refunds in
        // flight and the balance again. While Stripe answers that last read with the
        // 100.00 of before, the first reaches Stripe and records its refund.
        let balanceReads = 0;
        stripe.balances.during = async () => {
          balanceReads += 1;
          if (balanceReads !== 2 || !operation) return;
          await louezDb.db
            .update(louezDb.paymentRefundOperations)
            .set({ status: "succeeded", stripeRefundId: `re_srf_meanwhile_${counter}` })
            .where(orm.eq(louezDb.paymentRefundOperations.id, operation.id));
        };
        assert.deepEqual(
          await rpcRefusalOf(
            rpc(OWNER, "dashboard.payments.refund", {
              paymentId: second.paymentId,
              amount: "80.00",
            }),
          ),
          {
            code: "REFUND_EXCEEDS_AVAILABLE_BALANCE",
            retryable: false,
            details: { available: "20.00", requested: "80.00", currency: "EUR" },
          },
        );
        assert.equal(balanceReads, 2);
        assert.deepEqual(
          (await operationsOf(first.paymentId)).map((o) => o.status),
          ["succeeded"],
        );
        assert.deepEqual(await operationsOf(second.paymentId), []);
      } finally {
        stripe.balances.during = undefined;
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("an Express refund is admitted on the lock's own connection, borrowing nothing more from the pool; an approval is asked once the lock is released", async () => {
      const authorization = await key();
      const accountId = freshAccount();
      const paid = await onlinePayment({ accountId });
      const name = balanceLockName({ accountId, currency: "EUR" });
      // Each connection or query taken from the pool while the lock's run is under way.
      const borrowed: string[] = [];
      const pool = louezDb.db.$client as unknown as Record<string, (...args: unknown[]) => unknown>;
      const watched = (["getConnection", "query", "execute"] as const).map((method) => {
        const original = pool[method];
        assert.ok(original, method);
        return mock.method(pool, method, (...args: unknown[]) => {
          if (lockRun.lockedDb) borrowed.push(method);
          return Reflect.apply(original, louezDb.db.$client, args);
        });
      });
      try {
        stripe.balances.answer = coveredHolding(10_000);
        lockRun.inFlightReadOn.length = 0;
        const recordedOn: Array<{ holder: number; me: number }> = [];
        hooks.beforeRequest = async (tx) => {
          const [rows] = await tx.execute(
            orm.sql`SELECT IS_USED_LOCK(${name}) AS holder, CONNECTION_ID() AS me`,
          );
          const [row] = rows as unknown as Array<{ holder: unknown; me: unknown }>;
          recordedOn.push({ holder: Number(row?.holder), me: Number(row?.me) });
        };
        const done = (await rpc(OWNER, "dashboard.payments.refund", {
          paymentId: paid.paymentId,
          amount: "30.00",
        })) as RefundAnswer;
        assert.equal(done.refund.status, "succeeded");
        // The operation recorded in a transaction on the connection that holds the lock.
        assert.equal(recordedOn.length, 1);
        assert.ok((recordedOn[0]?.me ?? 0) > 0);
        assert.equal(recordedOn[0]?.holder, recordedOn[0]?.me);
        assert.deepEqual(lockRun.inFlightReadOn, ["lock"]);
        assert.deepEqual(borrowed, []);

        // An agent's refund: its approval is recorded on the pool, after the lock.
        approvalOf(
          await mcpCall(authorization, "refund_payment", {
            paymentId: paid.paymentId,
            amount: "20.00",
          }),
        );
        assert.deepEqual(lockRun.inFlightReadOn, ["lock", "lock"]);
        assert.deepEqual(borrowed, []);
      } finally {
        for (const method of watched) method.mock.restore();
        hooks.beforeRequest = undefined;
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("the account's lock still taken after the wait: refused, retryable, nothing recorded; a Standard account takes no lock", async () => {
      const paid = await onlinePayment({ accountId: freshAccount() });
      const refund = (amount: string) =>
        rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount });
      const holder = await louezDb.db.$client.getConnection();
      const name = balanceLockName({ accountId: paid.accountId, currency: "EUR" });
      try {
        await holder.query("SELECT GET_LOCK(?, 0)", [name]);
        stripe.balances.answer = coveredHolding(10_000);
        const refusal = await rpcRefusalOf(refund("10.00"));
        assert.equal(refusal.code, "REFUND_BALANCE_UNAVAILABLE");
        assert.equal(refusal.retryable, true);
        assert.deepEqual(await operationsOf(paid.paymentId), []);
        assert.deepEqual(stripe.creates, []);

        stripe.balances.answer = STANDARD_BALANCE;
        assert.equal(((await refund("10.00")) as RefundAnswer).refund.status, "succeeded");

        // Given back: the account's refund goes.
        await holder.query("SELECT RELEASE_LOCK(?)", [name]);
        stripe.balances.answer = coveredHolding(10_000);
        assert.equal(((await refund("20.00")) as RefundAnswer).refund.status, "succeeded");
      } finally {
        await holder.query("SELECT RELEASE_LOCK(?)", [name]);
        holder.release();
        stripe.balances.answer = STANDARD_BALANCE;
      }
    });

    test("the reservation names who refunded from the dashboard, the amount, and the disputes", async () => {
      const paid = await onlinePayment();
      await rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "20.00" });
      stripe.behaviours.push({ refuse: "balance_insufficient" });
      await rpc(OWNER, "dashboard.payments.refund", { paymentId: paid.paymentId, amount: "15.00" });
      await louezDb.db.insert(louezDb.paymentDisputes).values({
        id: `dp_srf_won_${paid.paymentId}`,
        paymentId: paid.paymentId,
        reservationId: paid.reservationId,
        amountMinor: 1_000,
        currency: "EUR",
        status: "won",
        stripeStatus: "won",
      });
      const reservation = (await rpc(OWNER, "dashboard.reservations.get", {
        id: paid.reservationId,
      })) as {
        refunds: Array<{
          status: string;
          amount: string;
          currency: string;
          failure: { code: string } | null;
          requestedBy: { email: string } | null;
          approvedBy: unknown;
        }>;
        disputes: Array<{ paymentId: string; status: string }>;
      };
      assert.deepEqual(
        reservation.refunds
          // Asked in the same second: their order between them is not the point here.
          .toSorted((a, b) => Number(b.amount) - Number(a.amount))
          .map(({ status, amount, currency, failure, requestedBy, approvedBy }) => ({
            status,
            amount,
            currency,
            failure: failure?.code ?? null,
            requestedBy: requestedBy?.email ?? null,
            approvedBy,
          })),
        [
          {
            status: "succeeded",
            amount: "20.00",
            currency: "EUR",
            failure: null,
            requestedBy: "owner@srf.test",
            approvedBy: null,
          },
          {
            status: "failed",
            amount: "15.00",
            currency: "EUR",
            failure: "balance_insufficient",
            requestedBy: "owner@srf.test",
            approvedBy: null,
          },
        ],
      );
      assert.deepEqual(reservation.disputes, [{ paymentId: paid.paymentId, status: "won" }]);
    });

    test("an approval for 45.00 is carried out once: one operation with its id, one request to Stripe", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const args = { paymentId: paid.paymentId, amount: "45.00" };
      const id = approvalOf(await mcpCall(authorization, "refund_payment", args));
      // What the person sees: the refund, back to the card that paid.
      const row = await approvalRow(id);
      assert.match(JSON.stringify(row), /refundToCard/);
      await approve(id);
      const done = answer(
        await mcpCall(authorization, "refund_payment", { ...args, confirmationToken: id }),
      );

      assert.equal(done.refund.status, "succeeded");
      assert.equal(done.refund.amount, "45.00");
      const operations = await operationsOf(paid.paymentId);
      assert.deepEqual(
        operations.map((o) => [o.status, o.approvalId]),
        [["succeeded", id]],
      );
      assert.deepEqual(stripe.creates, [`refund:${operations[0]?.id}`]);

      // The same approval again: used, nothing more.
      const again = await mcpCall(authorization, "refund_payment", {
        ...args,
        confirmationToken: id,
      });
      assert.equal(errorOf(again)?.code, "APPROVAL_INVALID");
      assert.equal((errorOf(again)?.details as { reason?: string })?.reason, "used");
      assert.equal(stripe.creates.length, 1);

      // A second partial refund, then the rest is refused past what is left. Its approval
      // names the payment as it was taken, 120.00, not the 75.00 it keeps now.
      const secondAsk = await refunded(authorization, {
        paymentId: paid.paymentId,
        amount: "75.00",
      });
      const preview = JSON.stringify(await approvalRow(secondAsk.id));
      assert.match(preview, /payment of \D*120\.00/);
      assert.doesNotMatch(preview, /payment of \D*75\.00/);
      const second = answer(secondAsk.result);
      assert.equal(second.refund.status, "succeeded");
      const over = await mcpCall(authorization, "refund_payment", {
        paymentId: paid.paymentId,
        amount: "0.01",
      });
      assert.equal(errorOf(over)?.code, "REFUND_EXCEEDS_REFUNDABLE");
    });

    test("a refund landing between the approval and its carrying out ends the approval: state_changed, nothing sent", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const args = { paymentId: paid.paymentId, amount: "40.00" };
      const id = approvalOf(await mcpCall(authorization, "refund_payment", args));
      await approve(id);
      // A refund the store gave meanwhile, through another approved call.
      answer(
        (await refunded(authorization, { paymentId: paid.paymentId, amount: "10.00" })).result,
      );
      stripe.creates.length = 0;

      const late = await mcpCall(authorization, "refund_payment", {
        ...args,
        confirmationToken: id,
      });
      assert.equal(errorOf(late)?.code, "APPROVAL_INVALID");
      assert.equal((errorOf(late)?.details as { reason?: string })?.reason, "state_changed");
      assert.deepEqual(stripe.creates, []);
      assert.equal((await operationsOf(paid.paymentId)).length, 1);
    });

    test("Stripe does not answer: pending, never an error; get_refund reads it succeeded later", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      stripe.behaviours.push("lost_after");
      stripe.failures.list = 1;
      const { result } = await refunded(authorization, {
        paymentId: paid.paymentId,
        amount: "30.00",
      });
      const pending = answer(result);
      assert.equal(pending.refund.status, "pending");
      assert.equal(pending.refund.detail, "sending");

      await waitPassed(pending.refund.id);
      const read = answer(
        await mcpCall(authorization, "get_refund", {
          paymentId: paid.paymentId,
          refundId: pending.refund.id,
        }),
      );
      assert.equal(read.refund.status, "succeeded");
      // One refund at Stripe, whatever was sent again under its key.
      assert.equal(stripe.charges.get(paid.chargeId)?.refunds.length, 1);
    });

    test("Stripe refuses after the approval: failed with the reason, the approval spent", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      stripe.behaviours.push({ refuse: "charge_disputed" });
      const args = { paymentId: paid.paymentId, amount: "30.00" };
      const { id, result } = await refunded(authorization, args);
      const failed = answer(result);
      assert.equal(failed.refund.status, "failed");
      assert.equal(failed.refund.failure?.code, "charge_disputed");
      const again = await mcpCall(authorization, "refund_payment", {
        ...args,
        confirmationToken: id,
      });
      assert.equal((errorOf(again)?.details as { reason?: string })?.reason, "used");
    });

    test("two approvals for the whole payment carried out at once: the second is refused by the first", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const args = { paymentId: paid.paymentId, amount: "120.00" };
      const first = approvalOf(await mcpCall(authorization, "refund_payment", args));
      await approve(first);
      const second = approvalOf(
        await mcpCall(authorization, "refund_payment", { ...args, reason: "duplicate" }),
      );
      await approve(second);
      const results = await raceOnLockedRow(
        database,
        { table: "reservations", id: paid.reservationId },
        [
          () => mcpCall(authorization, "refund_payment", { ...args, confirmationToken: first }),
          () =>
            mcpCall(authorization, "refund_payment", {
              ...args,
              reason: "duplicate",
              confirmationToken: second,
            }),
        ],
      );
      const codes = results.map((r) => (r.isError ? errorOf(r)?.code : "ok")).sort();
      assert.deepEqual(codes, ["REFUND_EXCEEDS_REFUNDABLE", "ok"]);
      assert.equal(stripe.charges.get(paid.chargeId)?.refunds.length, 1);
    });

    test("a payment in another currency, and one in yen, are refunded in their own units", async () => {
      const authorization = await key();
      const francs = await onlinePayment({ currency: "CHF" });
      const chf = answer(
        (await refunded(authorization, { paymentId: francs.paymentId, amount: "20.00" })).result,
      );
      assert.deepEqual([chf.refund.amount, chf.refund.currency], ["20.00", "CHF"]);
      const yen = await onlinePayment({ currency: "JPY", minor: 5_000 });
      const jpy = answer(
        (await refunded(authorization, { paymentId: yen.paymentId, amount: "1500" })).result,
      );
      assert.deepEqual([jpy.refund.amount, jpy.refund.currency], ["1500", "JPY"]);
      assert.equal(stripe.charges.get(yen.chargeId)?.refunds[0]?.amount, 1_500);
    });

    test("a dispute landing between the checks and the record refuses the call and leaves the approval approved; it then ends state_changed", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const args = { paymentId: paid.paymentId, amount: "45.00" };
      const id = approvalOf(await mcpCall(authorization, "refund_payment", args));
      await approve(id);
      // The dispute webhook commits, taking no lock of the reservation's, once the call
      // checked the payment and consumed the approval.
      const disputeId = `dp_srf_${++counter}`;
      hooks.beforeRequest = async () => {
        hooks.beforeRequest = undefined;
        await louezDb.db.insert(louezDb.paymentDisputes).values({
          id: disputeId,
          paymentId: paid.paymentId,
          reservationId: paid.reservationId,
          amountMinor: 12_000,
          currency: "EUR",
          status: "open",
          stripeStatus: "needs_response",
        } as never);
      };
      const refused = await mcpCall(authorization, "refund_payment", {
        ...args,
        confirmationToken: id,
      });
      assert.equal(errorOf(refused)?.code, "PAYMENT_DISPUTED", textOf(refused));
      assert.equal((await approvalRow(id)).status, "approved", "the approval is not spent");
      assert.deepEqual(await operationsOf(paid.paymentId), []);
      assert.deepEqual(stripe.creates, []);

      // While it is open, refused before the approval is looked at.
      const still = await mcpCall(authorization, "refund_payment", {
        ...args,
        confirmationToken: id,
      });
      assert.equal(errorOf(still)?.code, "PAYMENT_DISPUTED");
      // Won since: the payment is not as the person saw it.
      await louezDb.db
        .update(louezDb.paymentDisputes)
        .set({ status: "won" })
        .where(orm.eq(louezDb.paymentDisputes.id, disputeId));
      const late = await mcpCall(authorization, "refund_payment", {
        ...args,
        confirmationToken: id,
      });
      assert.equal(errorOf(late)?.code, "APPROVAL_INVALID");
      assert.equal((errorOf(late)?.details as { reason?: string })?.reason, "state_changed");
      assert.deepEqual(stripe.creates, []);
    });

    test("a refund whose answer was not recorded after its commit is answered, then answered from its key as it is now", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const path = `/payments/${paid.paymentId}/refunds`;
      const body = { amount: "45.00" };
      const asked = await openApi("POST", path, body, { authorization });
      const id = ((await asked.json()) as { data?: { details?: { approval?: { id: string } } } })
        .data?.details?.approval?.id;
      assert.ok(id);
      await approve(id);
      const headers = { authorization, "louez-confirmation": id, "idempotency-key": "lost-1" };
      // The record of the answer fails, after the refund committed.
      const connection = await database.connect();
      await connection.query(`CREATE TRIGGER srf_lose_answer BEFORE UPDATE ON api_operations FOR EACH ROW
      BEGIN
        IF NEW.status = 'succeeded' AND NEW.procedure = 'dashboard.payments.refund' THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'the answer is lost';
        END IF;
      END`);
      let first: Response;
      try {
        first = await openApi("POST", path, body, headers);
      } finally {
        await connection.query("DROP TRIGGER srf_lose_answer");
        await connection.end();
      }
      assert.equal(first.status, 200, await first.clone().text());
      const refund = ((await first.json()) as { refund: { id: string } }).refund;

      const again = await openApi("POST", path, body, headers);
      assert.equal(again.status, 200, await again.clone().text());
      assert.equal(again.headers.get("louez-replayed"), "true");
      const replayed = (await again.json()) as { refund: { id: string; status: string } };
      assert.equal(replayed.refund.id, refund.id);
      assert.equal(replayed.refund.status, "succeeded");
      assert.equal(stripe.creates.length, 1, "nothing sent again");
      assert.equal((await operationsOf(paid.paymentId)).length, 1);
    });

    test("a refund Stripe holds pending answers pending and processing through both tools, counts once in what is left, and reads succeeded once Stripe says so", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      stripe.makes.status = "pending";
      const { result } = await refunded(authorization, {
        paymentId: paid.paymentId,
        amount: "45.00",
      });
      const asked = answer(result);
      assert.equal(asked.refund.status, "pending");
      assert.equal(asked.refund.detail, "processing");
      assert.doesNotMatch(textOf(result), /succeeded/);
      const [made] = stripe.charges.get(paid.chargeId)?.refunds ?? [];
      assert.ok(made);
      assert.deepEqual(
        (await operationsOf(paid.paymentId)).map((operation) => operation.status),
        ["pending"],
      );

      const read = () =>
        mcpCall(authorization, "get_refund", {
          paymentId: paid.paymentId,
          refundId: asked.refund.id,
        });
      await waitPassed(asked.refund.id);
      const still = answer(await read());
      assert.equal(still.refund.status, "pending");
      assert.equal(still.refund.detail, "processing");

      // Recorded as Stripe counts it: 45.00 refunded, counted once in what is left.
      const over = await mcpCall(authorization, "refund_payment", {
        paymentId: paid.paymentId,
        amount: "75.01",
      });
      assert.equal(errorOf(over)?.code, "REFUND_EXCEEDS_REFUNDABLE");
      assert.deepEqual(
        {
          refunded: errorOf(over)?.details?.refunded,
          inFlight: errorOf(over)?.details?.inFlight,
          refundable: errorOf(over)?.details?.refundable,
        },
        { refunded: "45.00", inFlight: "0.00", refundable: "75.00" },
      );

      // Stripe states it succeeded; the next read past the wait looks it up.
      stripe.settle(paid.chargeId, made.id, "succeeded");
      await waitPassed(asked.refund.id);
      const done = answer(await read());
      assert.equal(done.refund.status, "succeeded");
      assert.equal(done.refund.detail, null);
      assert.equal(stripe.creates.length, 1);
    });

    test("reading a pending refund often calls Stripe once per wait; two reads at once, once", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      stripe.behaviours.push("timeout_before");
      const pending = answer(
        (await refunded(authorization, { paymentId: paid.paymentId, amount: "30.00" })).result,
      );
      assert.equal(pending.refund.status, "pending");
      const read = () =>
        mcpCall(authorization, "get_refund", {
          paymentId: paid.paymentId,
          refundId: pending.refund.id,
        });
      const before = stripe.calls();
      for (let time = 0; time < 5; time++) {
        assert.equal(answer(await read()).refund.status, "pending");
      }
      assert.equal(stripe.calls(), before, "no read reaches Stripe within the wait");

      await waitPassed(pending.refund.id);
      stripe.behaviours.push("timeout_before", "timeout_before");
      const creates = stripe.creates.length;
      await Promise.all([read(), read()]);
      assert.equal(stripe.creates.length, creates + 1, "one attempt for two reads at once");
      for (let time = 0; time < 3; time++) await read();
      assert.equal(stripe.creates.length, creates + 1, "and none after it within the wait");
    });

    test("a refund that failed after its credit note was issued reads failed, with its row and the note to correct", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const done = answer(
        (await refunded(authorization, { paymentId: paid.paymentId, amount: "45.00" })).result,
      );
      const [operation] = await louezDb.db
        .select({ refundPaymentId: louezDb.paymentRefundOperations.refundPaymentId })
        .from(louezDb.paymentRefundOperations)
        .where(orm.eq(louezDb.paymentRefundOperations.id, done.refund.id));
      const refundPaymentId = operation?.refundPaymentId;
      assert.ok(refundPaymentId);
      // Its credit note issued, then Stripe reports the refund failed.
      const noteId = `srf_inv_${String(++counter).padStart(13, "0")}`;
      await louezDb.db.insert(louezDb.invoices).values({
        id: noteId,
        storeId: STORE,
        reservationId: paid.reservationId,
        customerId: CUSTOMER,
        type: "credit_note",
        kind: "credit_note",
        number: `AV-SRF-${counter}`,
        issueDate: "2031-06-04",
        currency: "EUR",
        sellerSnapshot: {},
        buyerSnapshot: {},
        lines: [],
        vatBreakdown: [],
        totalExclTax: "-45.00",
        totalTax: "0.00",
        totalInclTax: "-45.00",
        en16931Snapshot: {},
        documentId: noteId,
        processingRule: "b2c",
      } as never);
      await louezDb.db
        .insert(louezDb.invoicePayments)
        .values({ id: noteId, invoiceId: noteId, paymentId: refundPaymentId } as never);
      await louezDb.db
        .update(louezDb.payments)
        .set({ status: "failed" })
        .where(orm.eq(louezDb.payments.id, refundPaymentId));
      await louezDb.db
        .update(louezDb.paymentRefundOperations)
        .set({ status: "failed", failureCode: "expired_or_canceled_card" })
        .where(orm.eq(louezDb.paymentRefundOperations.id, done.refund.id));

      const read = (await mcpCall(authorization, "get_refund", {
        paymentId: paid.paymentId,
        refundId: done.refund.id,
      })) as ToolResult;
      const failed = answer(read) as unknown as {
        refund: { status: string; refundPaymentId: string | null; creditNote: Json };
      };
      assert.equal(failed.refund.status, "failed");
      assert.equal(failed.refund.refundPaymentId, refundPaymentId);
      assert.deepEqual(failed.refund.creditNote, {
        status: "issued",
        number: `AV-SRF-${counter}`,
        needsCorrection: true,
      });
    });

    test("REST answers as MCP does; a read-only key reads a refund and cannot refund", async () => {
      const authorization = await key();
      const paid = await onlinePayment();
      const first = await openApi(
        "POST",
        `/payments/${paid.paymentId}/refunds`,
        { amount: "10.00" },
        {
          authorization,
        },
      );
      assert.equal(first.status, 412);
      const body = (await first.json()) as { data?: { details?: { approval?: { id: string } } } };
      const id = body.data?.details?.approval?.id;
      assert.ok(id);
      await approve(id);
      const done = await openApi(
        "POST",
        `/payments/${paid.paymentId}/refunds`,
        { amount: "10.00" },
        {
          authorization,
          "louez-confirmation": id,
        },
      );
      assert.equal(done.status, 200, await done.clone().text());
      const refund = ((await done.json()) as { refund: { id: string; status: string } }).refund;
      assert.equal(refund.status, "succeeded");

      const reader = await key({ ...WRITE, payments: "read" });
      const read = await openApi("GET", `/payments/${paid.paymentId}/refunds/${refund.id}`, null, {
        authorization: reader,
      });
      assert.equal(read.status, 200);
      const refused = await mcpCall(reader, "refund_payment", {
        paymentId: paid.paymentId,
        amount: "5.00",
      });
      assert.equal(refused.isError, true);

      // Another store's payment, and a refund with no operation (made in Stripe's own
      // dashboard), are not found.
      const elsewhere = await openApi(
        "GET",
        `/payments/${paid.paymentId}/refunds/no_such_refund_00001`,
        null,
        {
          authorization: reader,
        },
      );
      assert.equal(elsewhere.status, 404);
    });
  },
);
