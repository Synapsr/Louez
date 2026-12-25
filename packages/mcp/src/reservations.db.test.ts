import assert from "node:assert/strict";
import { after, before, describe, mock, test } from "node:test";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import type { SignedDocumentsPort } from "@louez/api/platform/ports/signed-documents";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { apiDependencyUrl } from "./testing/cjs-named-exports";

// A dashboard session, read from a test header: Better Auth stays out. The
// owner decides an override's approval with it, as the approval's page does.
const SESSION_HEADER = "x-test-session-user";
mock.module(apiDependencyUrl("@louez/auth"), {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@rt.test` } } : null;
        },
      },
    },
  },
});

// The reservation follow-up tools, through the app's real router and the
// real MCP and OpenAPI handlers: what an agent sees in the daily bundle, the
// confirmation of a status change, and the owner's approval of an override.

const OWNER = "rt_owner_user_000001";
const STORE = "rt_store_a_000000001";
const CUSTOMER = "rt_customer_00000001";

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;
type Json = Record<string, unknown>;

describe("reservation tools (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  /** The owner's answer on an approval's page: `handoffs.decide`, with their session, on RPC. */
  let decide: (input: object) => Promise<unknown>;
  let apiKeys: typeof import("@louez/api/services");
  let orm: typeof import("drizzle-orm");
  let exposure: import("@louez/api/platform/exposure").Exposure;
  let openApi: (
    method: string,
    path: string,
    body: object | null,
    headers: Record<string, string>,
  ) => Promise<Response>;
  let mcpCall: (authorization: string, name: string, args: object) => Promise<ToolResult>;
  let mcpTools: (authorization: string) => Promise<string[]>;
  let mcpToolList: (
    authorization: string,
  ) => Promise<Awaited<ReturnType<Client["listTools"]>>["tools"]>;

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: () => {},
    signedDocuments: {
      // The app's documents, reduced here to the contract's terms.
      fingerprint: async (tx, target) => {
        const { readContractTermsHash } = await import("@louez/api/services/contract-terms");
        return readContractTermsHash(target.reservationId, tx);
      },
      render: async () => null,
    } satisfies SignedDocumentsPort,
  };

  before(async () => {
    database = await createTestDatabase("api_reservation_tools");
    louezDb = await import("@louez/db");
    apiKeys = await import("@louez/api/services");
    orm = await import("drizzle-orm");
    const { appRouter } = await import("@louez/api/router");
    const { createExposure } = await import("@louez/api/platform/exposure");
    const { createOpenApiHandler, handleOpenApiRequest } =
      await import("@louez/api/platform/openapi");
    const { handleMcpRequest } = await import("./transports/http");
    exposure = createExposure(appRouter);

    const { RPCHandler } = await import("@orpc/server/fetch");
    const { createORPCClient } = await import("@orpc/client");
    const { RPCLink } = await import("@orpc/client/fetch");
    const rpcHandler = new RPCHandler(appRouter);
    const client = createORPCClient<{
      dashboard: { handoffs: { decide: (input: object) => Promise<unknown> } };
    }>(
      new RPCLink({
        url: "http://louez.test/api/rpc",
        headers: { [SESSION_HEADER]: OWNER, cookie: `louez_active_store=${STORE}` },
        fetch: async (request) => {
          const { response } = await rpcHandler.handle(request, {
            prefix: "/api/rpc",
            context: { headers: request.headers, transport: "rpc", ports, receipt: {} },
          });
          return response ?? new Response(null, { status: 404 });
        },
      }),
    );
    decide = (input) => client.dashboard.handoffs.decide(input);

    const openApiHandler = createOpenApiHandler(exposure.router);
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
        { ports },
      )) ?? new Response(null, { status: 404 });

    const httpOptions = {
      ports,
      procedures: exposure.procedures,
    };
    const connect = async (authorization: string) => {
      const mcp = new Client({ name: "test", version: "0.0.0" });
      await mcp.connect(
        new StreamableHTTPClientTransport(new URL("http://louez.test/api/mcp"), {
          requestInit: { headers: { authorization } },
          fetch: (url, init) => handleMcpRequest(new Request(url, init), httpOptions),
        }),
      );
      return mcp;
    };
    mcpCall = async (authorization, name, args) => {
      const mcp = await connect(authorization);
      try {
        return await mcp.callTool({ name, arguments: args as Json });
      } finally {
        await mcp.close();
      }
    };
    mcpToolList = async (authorization) => {
      const mcp = await connect(authorization);
      try {
        return (await mcp.listTools()).tools;
      } finally {
        await mcp.close();
      }
    };
    mcpTools = async (authorization) => (await mcpToolList(authorization)).map((tool) => tool.name);

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@rt.test" });
    await louezDb.db
      .insert(louezDb.stores)
      .values({ id: STORE, userId: OWNER, name: "Tools store", slug: "rt-store-a" });
    await louezDb.db
      .insert(louezDb.storeMembers)
      .values({ storeId: STORE, userId: OWNER, role: "owner" });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@rt.test",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const readOnly: Permissions = {
    reservations: "read",
    products: "read",
    customers: "read",
    categories: "read",
    payments: "read",
    analytics: "read",
    settings: "read",
  };

  async function key(permissions: Permissions = { ...readOnly, reservations: "write" }) {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Reservations agent",
      permissions,
    });
    return `Bearer ${created.key}`;
  }

  const output = (result: ToolResult) => {
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent as Json;
  };
  const toolError = (result: ToolResult) =>
    (result.structuredContent as { error?: { code?: string } } | undefined)?.error;
  const tokenOf = (result: ToolResult) => {
    const error = toolError(result) as { code?: string; details?: { confirmationToken?: string } };
    assert.equal(error?.code, "CONFIRMATION_REQUIRED", JSON.stringify(result.content));
    return error.details?.confirmationToken ?? "";
  };

  /** The approval an override asks for, approved by the owner on its page: its id. */
  const approvedId = async (result: ToolResult) => {
    const error = toolError(result) as {
      code?: string;
      details?: { confirmationToken?: string; approval?: { id: string } };
    };
    assert.equal(error?.code, "APPROVAL_REQUIRED", JSON.stringify(result.content));
    const id = error.details?.approval?.id ?? "";
    assert.equal(error.details?.confirmationToken, id);
    const [row] = await louezDb.db
      .select()
      .from(louezDb.apiHandoffs)
      .where(orm.eq(louezDb.apiHandoffs.id, id));
    assert.ok(row, `approval ${id}`);
    await decide({
      id,
      decision: "approve",
      revision: row.revision,
      shown: row.bindingHash,
      acknowledged: true,
    });
    return id;
  };

  let counter = 0;
  async function reservation(status: "pending" | "confirmed" | "ongoing", endDate?: Date) {
    const id = `rt_res_${String(++counter).padStart(14, "0")}`;
    // A fixture, so it may start in any status.
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: `2030-${String(counter).padStart(4, "0")}`,
      status,
      startDate: new Date("2030-06-01T09:00:00Z"),
      endDate: endDate ?? new Date("2030-06-03T09:00:00Z"),
      subtotalAmount: "20.00",
      depositAmount: "0.00",
      totalAmount: "20.00",
    });
    return id;
  }

  const statusOf = async (id: string) =>
    (
      await louezDb.db.query.reservations.findFirst({
        where: orm.eq(louezDb.reservations.id, id),
        columns: { status: true },
      })
    )?.status;

  test("every follow-up tool is in the daily bundle", async () => {
    const tools = exposure.procedures.filter(
      (entry) =>
        entry.path.startsWith("dashboard.reservations.") ||
        entry.path === "dashboard.search.global",
    );
    assert.deepEqual(tools.map((entry) => entry.meta.mcp.name).sort(), [
      "reservations_archive",
      "reservations_cancel",
      "reservations_cancel_return",
      "reservations_create",
      "reservations_create_signing_link",
      "reservations_get",
      "reservations_get_planning_timeline",
      "reservations_get_preparation_sheet",
      "reservations_get_signed_document",
      "reservations_get_signing_link",
      "reservations_list",
      "reservations_list_archive_years",
      "reservations_list_calendar_period",
      "reservations_list_overdue",
      "reservations_list_returns",
      "reservations_list_upcoming",
      "reservations_poll",
      "reservations_record_return",
      "reservations_restore",
      "reservations_revoke_signing_link",
      "reservations_set_prepared",
      "reservations_update",
      "reservations_update_delivery_fee",
      "reservations_update_late_fee",
      "reservations_update_notes",
      "reservations_update_status",
      "search_global",
    ]);
    assert.deepEqual([...new Set(tools.map((entry) => entry.meta.mcp.bundle))], ["daily"]);
    const writer = await mcpTools(await key());
    for (const tool of tools) {
      assert.ok(writer.includes(tool.meta.mcp.name), `${tool.meta.mcp.name} is listed`);
    }
    // check_availability stays a hand-written tool until lot 2b.
    assert.ok(writer.includes("check_availability"));

    const reader = await mcpTools(await key(readOnly));
    assert.ok(reader.includes("reservations_get"));
    assert.ok(
      !reader.includes("reservations_update_status"),
      "a read-only key does not see writes",
    );
  });

  test("a delivery's distance comes with its unit, on MCP and OpenAPI", async () => {
    const authorization = await key();
    const id = await reservation("confirmed");
    await louezDb.db
      .update(louezDb.reservations)
      .set({ deliveryDistanceKm: "16.58", deliveryDistanceUnit: "mi" })
      .where(orm.eq(louezDb.reservations.id, id));
    const fromMcp = output(await mcpCall(authorization, "reservations_get", { id }));
    const fromRest = (await (
      await openApi("GET", `/reservations/${id}`, null, { authorization })
    ).json()) as Json;
    for (const got of [fromMcp, fromRest]) {
      assert.equal(got.distanceUnit, "mi");
      assert.equal(got.deliveryDistance, "10.30");
      assert.equal(got.deliveryDistanceKm, null);
      assert.equal(got.returnDistance, null);
    }
  });

  test("an agent lists, reads, polls, follows and updates the reservations", async () => {
    const authorization = await key();
    const pending = await reservation("pending");
    const late = await reservation("ongoing", new Date(Date.now() - 2 * 86_400_000));

    const listed = output(await mcpCall(authorization, "reservations_list", { limit: 10 }));
    assert.ok((listed.items as Json[]).some((item) => item.id === pending));
    // Every sort reads the same on MCP and OpenAPI, each item with its payment status.
    for (const sort of ["customer", "endDate", "paymentStatus"]) {
      const viaTool = output(
        await mcpCall(authorization, "reservations_list", {
          sort,
          sortDirection: "asc",
          limit: 10,
        }),
      );
      const viaRest = (await (
        await openApi("GET", `/reservations?sort=${sort}&sortDirection=asc&limit=10`, null, {
          authorization,
        })
      ).json()) as Json;
      const idsOf = (page: Json) => (page.items as Json[]).map((item) => item.id);
      assert.deepEqual(idsOf(viaRest), idsOf(viaTool), sort);
      assert.equal(
        (viaTool.items as Json[]).find((item) => item.id === pending)?.paymentStatus,
        "unpaid",
        sort,
      );
    }

    // A checkout the customer left: its row says when Stripe said its session was over.
    const settledAt = new Date("2030-05-20T10:00:00Z");
    await louezDb.db.insert(louezDb.payments).values({
      id: `rt_pay_${pending.slice(-14)}`,
      reservationId: pending,
      amount: "20.00",
      type: "rental",
      method: "stripe",
      status: "cancelled",
      stripeCheckoutSessionId: `cs_rt_${pending.slice(-14)}`,
      sessionSettledAt: settledAt,
    });
    const got = output(await mcpCall(authorization, "reservations_get", { id: pending }));
    assert.equal(got.id, pending);
    assert.equal((got.customer as Json).firstName, "Ada");
    assert.deepEqual(
      (got.payments as Json[]).map((payment) => [payment.status, payment.sessionSettledAt]),
      [["cancelled", settledAt.toISOString()]],
    );

    const poll = output(await mcpCall(authorization, "reservations_poll", {}));
    assert.equal(poll.pendingCount, 1);

    const overdue = output(await mcpCall(authorization, "reservations_list_overdue", {}));
    assert.deepEqual(
      (overdue.items as Json[]).map((item) => item.id),
      [late],
    );
    output(await mcpCall(authorization, "reservations_list_upcoming", { days: 7 }));

    const notes = output(
      await mcpCall(authorization, "reservations_update_notes", {
        id: pending,
        notes: "Call before",
      }),
    );
    assert.equal(notes.internalNotes, "Call before");

    // A rejection emails the customer: it waits for the confirmation.
    const first = await mcpCall(authorization, "reservations_update_status", {
      id: pending,
      status: "rejected",
    });
    const token = tokenOf(first);
    assert.equal(await statusOf(pending), "pending");
    const rejected = output(
      await mcpCall(authorization, "reservations_update_status", {
        id: pending,
        status: "rejected",
        confirmationToken: token,
      }),
    );
    assert.equal(rejected.to, "rejected");
    assert.equal(await statusOf(pending), "rejected");
  });

  test("an agent confirms over the stock only once the owner approved the preview that lists the shortfalls", async (t) => {
    const authorization = await key();
    // Its bookings share the calendar's dates: gone once it ends.
    const created: string[] = [];
    t.after(async () => {
      await louezDb.db
        .delete(louezDb.reservationActivity)
        .where(orm.inArray(louezDb.reservationActivity.reservationId, created));
      await louezDb.db
        .delete(louezDb.reservationItems)
        .where(orm.inArray(louezDb.reservationItems.reservationId, created));
      await louezDb.db
        .delete(louezDb.reservations)
        .where(orm.inArray(louezDb.reservations.id, created));
    });
    const productId = `rt_prd_${String(++counter).padStart(14, "0")}`;
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Kayak",
      price: "10.00",
      pricingMode: "day",
      quantity: 1,
    });
    const line = async (reservationId: string, selectedAttributes?: Record<string, string>) => {
      created.push(reservationId);
      const itemId = `rt_itm_${String(++counter).padStart(14, "0")}`;
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId,
        productId,
        quantity: 1,
        selectedAttributes: selectedAttributes ?? null,
        unitPrice: "10.00",
        depositPerUnit: "0.00",
        totalPrice: "20.00",
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
      return itemId;
    };
    await line(await reservation("confirmed"));
    const pending = await reservation("pending");
    // The line keeps a colour, but this product is counted by quantity: the
    // colour restricts nothing in the stock check, so no choice is named.
    const itemId = await line(pending, { color: "red" });
    // Each shortfall names its line and what the stock check read of its choice.
    const shortfalls = [
      {
        productId,
        productName: "Kayak",
        combinationKey: null,
        requested: 1,
        available: 0,
        reservationItemId: itemId,
        selectedAttributes: null,
      },
    ];

    const refused = toolError(
      await mcpCall(authorization, "reservations_update_status", {
        id: pending,
        status: "confirmed",
      }),
    ) as { code?: string; details?: unknown };
    assert.deepEqual(
      { code: refused?.code, details: refused?.details },
      { code: "RESERVATION_INSUFFICIENT_CAPACITY", details: { shortfalls } },
    );

    const asked = await mcpCall(authorization, "reservations_update_status", {
      id: pending,
      status: "confirmed",
      allowOverbooking: true,
    });
    const preview = (
      toolError(asked) as {
        details?: { preview?: { summary?: string; details?: { overbooking?: unknown } } };
      }
    ).details?.preview;
    assert.deepEqual(preview?.details?.overbooking, { shortfalls });
    assert.match(preview?.summary ?? "", /Kayak, 1 asked, 0 free/);
    assert.doesNotMatch(preview?.summary ?? "", /red/);
    assert.equal(await statusOf(pending), "pending");

    const confirmed = output(
      await mcpCall(authorization, "reservations_update_status", {
        id: pending,
        status: "confirmed",
        allowOverbooking: true,
        confirmationToken: await approvedId(asked),
      }),
    );
    assert.equal(confirmed.to, "confirmed");
    const [row] = await louezDb.db
      .select({ metadata: louezDb.reservationActivity.metadata })
      .from(louezDb.reservationActivity)
      .where(
        orm.and(
          orm.eq(louezDb.reservationActivity.reservationId, pending),
          orm.eq(louezDb.reservationActivity.activityType, "confirmed"),
        ),
      );
    assert.deepEqual(
      { actor: row?.metadata?.actor, overbooked: row?.metadata?.overbooked },
      { actor: "mcp", overbooked: true },
    );
  });

  test("an agent confirms past the turnover buffer only once the owner approved the preview that lists its lines", async (t) => {
    const authorization = await key();
    // Its bookings share the calendar's dates, and its buffer the store: gone once it ends.
    const created: string[] = [];
    t.after(async () => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: null })
        .where(orm.eq(louezDb.stores.id, STORE));
      await louezDb.db
        .delete(louezDb.reservationActivity)
        .where(orm.inArray(louezDb.reservationActivity.reservationId, created));
      await louezDb.db
        .delete(louezDb.reservationItems)
        .where(orm.inArray(louezDb.reservationItems.reservationId, created));
      await louezDb.db
        .delete(louezDb.reservations)
        .where(orm.inArray(louezDb.reservations.id, created));
    });
    await louezDb.db
      .update(louezDb.stores)
      .set({
        settings: {
          reservationMode: "request",
          advanceNoticeMinutes: 0,
          turnoverBufferMinutes: 120,
        },
      })
      .where(orm.eq(louezDb.stores.id, STORE));
    const productId = `rt_prd_${String(++counter).padStart(14, "0")}`;
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Kayak",
      price: "10.00",
      pricingMode: "day",
      quantity: 1,
    });
    const line = async (reservationId: string) => {
      created.push(reservationId);
      const itemId = `rt_itm_${String(++counter).padStart(14, "0")}`;
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId,
        productId,
        quantity: 1,
        unitPrice: "10.00",
        depositPerUnit: "0.00",
        totalPrice: "20.00",
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
      return itemId;
    };
    // Back an hour before the request starts; the store asks two.
    const returned = `rt_res_${String(++counter).padStart(14, "0")}`;
    await louezDb.db.insert(louezDb.reservations).values({
      id: returned,
      storeId: STORE,
      customerId: CUSTOMER,
      number: `2030-${String(counter).padStart(4, "0")}`,
      status: "confirmed",
      startDate: new Date("2030-05-30T09:00:00Z"),
      endDate: new Date("2030-06-01T08:00:00Z"),
      subtotalAmount: "20.00",
      depositAmount: "0.00",
      totalAmount: "20.00",
    });
    await line(returned);
    const pending = await reservation("pending");
    const itemId = await line(pending);
    const shortfalls = [
      {
        productId,
        productName: "Kayak",
        combinationKey: null,
        requested: 1,
        available: 0,
        reservationItemId: itemId,
        selectedAttributes: null,
      },
    ];

    const refused = toolError(
      await mcpCall(authorization, "reservations_update_status", {
        id: pending,
        status: "confirmed",
      }),
    ) as { code?: string; details?: unknown };
    assert.deepEqual(
      { code: refused?.code, details: refused?.details },
      { code: "RESERVATION_TURNOVER_BUFFER_CONFLICT", details: { shortfalls } },
    );

    const asked = await mcpCall(authorization, "reservations_update_status", {
      id: pending,
      status: "confirmed",
      overrideTurnoverBuffer: true,
    });
    const preview = (
      toolError(asked) as { details?: { preview?: { details?: { turnoverBuffer?: unknown } } } }
    ).details?.preview;
    assert.deepEqual(preview?.details?.turnoverBuffer, {
      shortfalls,
      turnoverBufferMinutes: 120,
    });
    assert.equal(await statusOf(pending), "pending");

    const confirmed = output(
      await mcpCall(authorization, "reservations_update_status", {
        id: pending,
        status: "confirmed",
        overrideTurnoverBuffer: true,
        confirmationToken: await approvedId(asked),
      }),
    );
    assert.equal(confirmed.to, "confirmed");
    const [row] = await louezDb.db
      .select({ metadata: louezDb.reservationActivity.metadata })
      .from(louezDb.reservationActivity)
      .where(
        orm.and(
          orm.eq(louezDb.reservationActivity.reservationId, pending),
          orm.eq(louezDb.reservationActivity.activityType, "confirmed"),
        ),
      );
    assert.deepEqual(
      {
        actor: row?.metadata?.actor,
        turnoverBufferOverridden: row?.metadata?.turnoverBufferOverridden,
      },
      { actor: "mcp", turnoverBufferOverridden: true },
    );
  });

  test("a calendar window comes a page at a time with a cursor; the API gets it whole", async () => {
    const authorization = await key();
    const window = { from: "2030-06-01T00:00:00Z", to: "2030-06-30T00:00:00Z" };
    for (let index = 0; index < 3; index++) await reservation("confirmed");
    const all = output(await mcpCall(authorization, "reservations_list_calendar_period", window))
      .items as Json[];
    assert.ok(all.length >= 3);

    // Pages of two, read on with each nextCursor, give every entry once, in order.
    const read: string[] = [];
    let cursor: unknown;
    do {
      const page = output(
        await mcpCall(authorization, "reservations_list_calendar_period", {
          ...window,
          limit: 2,
          ...(cursor ? { cursor } : {}),
        }),
      );
      assert.ok((page.items as Json[]).length <= 2);
      read.push(...(page.items as Json[]).map((item) => String(item.id)));
      cursor = page.nextCursor;
    } while (cursor);
    assert.deepEqual(
      read,
      all.map((item) => String(item.id)),
    );

    const planning = output(
      await mcpCall(authorization, "reservations_get_planning_timeline", { ...window, limit: 1 }),
    );
    // These fixtures have no lines to draw: one empty page, no cursor.
    assert.deepEqual(planning.items, []);
    assert.equal(planning.nextCursor, null);

    const whole = (await (
      await openApi("GET", `/reservations/calendar?from=${window.from}&to=${window.to}`, null, {
        authorization,
      })
    ).json()) as Json;
    assert.equal((whole.items as Json[]).length, all.length);
    assert.equal(whole.nextCursor, null);
  });

  test("a late return shows its fee first, over MCP and REST, and the fee is changed after it", async () => {
    const authorization = await key();
    // A day and a half late.
    const id = await reservation("ongoing", new Date(Date.now() - 1.5 * 86_400_000));
    await louezDb.db
      .update(louezDb.reservations)
      .set({
        startDate: new Date(Date.now() - 4 * 86_400_000),
        lateFeeRule: { method: "fixed_per_day", amount: "15.00", graceMinutes: 60, cap: null },
      })
      .where(orm.eq(louezDb.reservations.id, id));
    await louezDb.db.insert(louezDb.reservationItems).values({
      reservationId: id,
      productId: null,
      isCustomItem: true,
      quantity: 1,
      unitPrice: "20.00",
      depositPerUnit: "0.00",
      totalPrice: "20.00",
      productSnapshot: { name: "Kayak", description: null, images: [] },
    });

    const read = output(await mcpCall(authorization, "reservations_get", { id }));
    assert.equal(((read.lateFee as Json).estimated as Json).amount, "30.00");
    const asked = await mcpCall(authorization, "reservations_update_status", {
      id,
      status: "completed",
      lateFee: { amount: "20.00" },
    });
    assert.ok(JSON.stringify(asked.content).includes("20.00"), JSON.stringify(asked.content));
    assert.equal(await statusOf(id), "ongoing");
    const returned = output(
      await mcpCall(authorization, "reservations_update_status", {
        id,
        status: "completed",
        lateFee: { amount: "20.00" },
        confirmationToken: tokenOf(asked),
      }),
    );
    assert.equal((returned.lateFee as Json).amount, "20.00");

    const waive = { id, lateFee: { waive: true, reason: "goodwill" } };
    const token = tokenOf(await mcpCall(authorization, "reservations_update_late_fee", waive));
    const waived = output(
      await mcpCall(authorization, "reservations_update_late_fee", {
        ...waive,
        confirmationToken: token,
      }),
    );
    assert.deepEqual([waived.previous, waived.amount], ["20.00", "0.00"]);

    const patch = (body: Json, headers: Record<string, string> = {}) =>
      openApi("PATCH", `/reservations/${id}/late-fee`, body, { authorization, ...headers });
    const body = { lateFee: { amount: "12.50" } };
    const refused = await patch(body);
    assert.equal(refused.status, 412, await refused.clone().text());
    const { details } = ((await refused.json()) as { data: { details: Json } }).data;
    const changed = await patch(body, {
      "louez-confirmation": String(details.confirmationToken),
    });
    assert.equal(changed.status, 200, await changed.clone().text());
    assert.equal(((await changed.json()) as Json).amount, "12.50");
  });

  test("the follow-up is served at its REST paths", async () => {
    const authorization = await key();
    const id = await reservation("confirmed");
    const headers = { authorization };

    for (const path of [
      "/reservations",
      `/reservations/${id}`,
      "/reservations/counters",
      "/reservations/upcoming",
      "/reservations/overdue",
      "/reservations/calendar?from=2030-06-01T00:00:00Z&to=2030-06-30T00:00:00Z",
      "/reservations/planning?from=2030-06-01T00:00:00Z&to=2030-06-30T00:00:00Z",
      "/search?query=2030",
    ]) {
      const response = await openApi("GET", path, null, headers);
      assert.equal(response.status, 200, `${path}: ${await response.clone().text()}`);
    }
    const counters = (await (
      await openApi("GET", "/reservations/counters", null, headers)
    ).json()) as Json;
    assert.equal(typeof counters.pendingCount, "number", "counters is not read as an id");

    const pickedUp = await openApi(
      "POST",
      `/reservations/${id}/status`,
      { status: "ongoing" },
      headers,
    );
    assert.equal(pickedUp.status, 200, await pickedUp.clone().text());
    assert.equal(await statusOf(id), "ongoing");

    const cancel = await openApi("POST", `/reservations/${id}/cancel`, {}, headers);
    assert.equal(cancel.status, 412, "a cancellation waits for the confirmation");
    assert.equal(await statusOf(id), "ongoing");

    const missing = await openApi("GET", "/reservations/rt_missing", null, headers);
    assert.equal(missing.status, 404);
  });
  test("the store turns preparation on, then an agent and a script mark a reservation prepared", async (t) => {
    const authorization = await key({ ...readOnly, reservations: "write", settings: "write" });
    t.after(async () => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: null })
        .where(orm.eq(louezDb.stores.id, STORE));
    });
    const id = await reservation("confirmed");

    // Off by default: the rules say so, and a mark is refused.
    const before = output(await mcpCall(authorization, "settings_get", {}));
    assert.equal((before.reservationRules as Json).reservationPreparationEnabled, false);
    const refused = await mcpCall(authorization, "reservations_set_prepared", {
      id,
      prepared: true,
    });
    assert.equal(toolError(refused)?.code, "RESERVATION_PREPARATION_DISABLED");

    const turnedOn = output(
      await mcpCall(authorization, "settings_update_reservation_rules", {
        reservationPreparationEnabled: true,
      }),
    );
    assert.equal((turnedOn.reservationRules as Json).reservationPreparationEnabled, true);

    // An agent marks it, with the token reservations_get gave.
    const got = output(await mcpCall(authorization, "reservations_get", { id }));
    assert.equal(got.preparedAt, null);
    assert.equal(got.preparedBy, null);
    assert.equal(typeof got.preparationToken, "string");
    const marked = output(
      await mcpCall(authorization, "reservations_set_prepared", {
        id,
        prepared: true,
        preparationToken: got.preparationToken,
      }),
    );
    assert.equal(marked.prepared, true);
    assert.equal(marked.changed, true);
    assert.deepEqual(marked.preparedBy, { id: OWNER, name: null });
    assert.equal(
      (marked.links as Json).dashboard,
      `${TEST_APP_URL}/dashboard/reservations/${id}?store=${STORE}`,
    );
    const read = output(await mcpCall(authorization, "reservations_get", { id }));
    assert.equal(read.preparedAt, marked.preparedAt);

    // A script reads the rules and clears the mark over REST.
    const settings = await openApi("GET", "/settings", null, { authorization });
    assert.equal(
      ((await settings.json()) as { reservationRules: Json }).reservationRules
        .reservationPreparationEnabled,
      true,
    );
    const cleared = await openApi(
      "POST",
      `/reservations/${id}/preparation`,
      { prepared: false },
      { authorization },
    );
    assert.equal(cleared.status, 200, await cleared.clone().text());
    const body = (await cleared.json()) as Json;
    assert.equal(body.prepared, false);
    assert.equal(body.preparedAt, null);
    assert.equal(body.changed, true);

    const history = await louezDb.db
      .select({
        type: louezDb.reservationActivity.activityType,
        userId: louezDb.reservationActivity.userId,
        metadata: louezDb.reservationActivity.metadata,
      })
      .from(louezDb.reservationActivity)
      .where(orm.eq(louezDb.reservationActivity.reservationId, id));
    // Both may fall in the same second: compared by their type.
    assert.deepEqual(
      history
        .map((row) => [row.type, row.userId, row.metadata])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [
        ["preparation_cleared", OWNER, { actor: "api", reason: "unmarked" }],
        ["prepared", OWNER, { actor: "mcp" }],
      ],
    );

    // Only a confirmed reservation is marked.
    const pending = await reservation("pending");
    const notPreparable = await openApi(
      "POST",
      `/reservations/${pending}/preparation`,
      { prepared: true },
      { authorization },
    );
    assert.equal(notPreparable.status, 409);
    assert.equal(
      ((await notPreparable.json()) as { data: { code: string } }).data.code,
      "RESERVATION_NOT_PREPARABLE",
    );
  });

  test("a reservation tool's answer carries its links, on their own line too", async () => {
    const authorization = await key();
    const id = await reservation("pending");
    const dashboard = `${TEST_APP_URL}/dashboard/reservations/${id}?store=${STORE}`;
    const got = await mcpCall(authorization, "reservations_get", { id });
    const detail = output(got) as { links: Json; customer: { links: Json } | null };
    assert.deepEqual(detail.links, { dashboard });
    assert.deepEqual(detail.customer?.links, {
      dashboard: `${TEST_APP_URL}/dashboard/customers/${CUSTOMER}?store=${STORE}`,
    });
    const [text] = got.content as Array<{ type: string; text: string }>;
    assert.ok(text.text.includes(`Links to give the user: dashboard ${dashboard}.`), text.text);

    // Without customers read, the customer and its link are left out.
    const blind = await key({ ...readOnly, customers: "none" });
    const redacted = JSON.stringify(output(await mcpCall(blind, "reservations_get", { id })));
    assert.ok(!redacted.includes(CUSTOMER), redacted.slice(0, 300));
    assert.ok(redacted.includes(dashboard));
  });
  test("reservations_get_preparation_sheet and GET /reservations/{id}/preparation-sheet: one answer, the same refusals", async () => {
    const authorization = await key(readOnly);
    const id = await reservation("confirmed");
    // Two kayaks tracked unit by unit, one of them assigned.
    const productId = "rt_sheet_product_001";
    const unitId = "rt_sheet_unit_000001";
    const lineId = "rt_sheet_line_000001";
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Sheet kayak",
      price: "10.00",
      pricingMode: "day",
      quantity: 2,
      trackUnits: true,
    });
    await louezDb.db
      .insert(louezDb.productUnits)
      .values({ id: unitId, productId, identifier: "K-01" });
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: lineId,
      reservationId: id,
      productId,
      quantity: 2,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: "20.00",
      productSnapshot: { name: "Sheet kayak", description: null, images: [] },
    });
    await louezDb.db
      .insert(louezDb.reservationItemUnits)
      .values({ reservationItemId: lineId, productUnitId: unitId, identifierSnapshot: "K-01" });

    const got = await mcpCall(authorization, "reservations_get_preparation_sheet", { id });
    const viaMcp = output(got);
    const rest = await openApi("GET", `/reservations/${id}/preparation-sheet`, null, {
      authorization,
    });
    assert.equal(rest.status, 200, await rest.clone().text());
    assert.deepEqual(await rest.json(), viaMcp);

    const sheetUrl = `${TEST_APP_URL}/dashboard/reservations/${id}/preparation-sheet?store=${STORE}`;
    assert.deepEqual(viaMcp.links, { dashboard: sheetUrl });
    const [text] = got.content as Array<{ type: string; text: string }>;
    assert.ok(text.text.includes(`Links to give the user: dashboard ${sheetUrl}.`), text.text);
    assert.equal((viaMcp.customer as Json).firstName, "Ada");
    const [line] = viaMcp.lines as Array<{ units: { assigned: Json[]; missing: number } }>;
    assert.deepEqual(
      line?.units.assigned.map((unit) => [unit.productUnitId, unit.identifier]),
      [[unitId, "K-01"]],
    );
    assert.equal(line?.units.missing, 1);

    // A read: readOnlyHint, and the same call answers the same.
    const [tool] = (await mcpToolList(authorization)).filter(
      (candidate) => candidate.name === "reservations_get_preparation_sheet",
    );
    assert.equal(tool?.annotations?.readOnlyHint, true);
    assert.equal(tool?.annotations?.idempotentHint, true);
    assert.equal(tool?.annotations?.destructiveHint, false);

    const missing = await openApi("GET", "/reservations/rt_missing/preparation-sheet", null, {
      authorization,
    });
    assert.equal(missing.status, 404);
    assert.equal(
      ((await missing.json()) as { data?: { code?: string } }).data?.code,
      "RESERVATION_NOT_FOUND",
    );
    assert.equal(
      toolError(
        await mcpCall(authorization, "reservations_get_preparation_sheet", { id: "rt_missing" }),
      )?.code,
      "RESERVATION_NOT_FOUND",
    );

    const outsider = await key({ ...readOnly, reservations: "none" });
    const refused = await openApi("GET", `/reservations/${id}/preparation-sheet`, null, {
      authorization: outsider,
    });
    assert.equal(refused.status, 403);
    assert.equal(
      toolError(await mcpCall(outsider, "reservations_get_preparation_sheet", { id }))?.code,
      "PERMISSION_DENIED",
    );
  });
  test("a signing link for the customer, made, followed and revoked by an agent and the API, who never sign", async () => {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Signing agent",
      permissions: { ...readOnly, reservations: "write" },
    });
    // Its confirmations off: each call runs at once.
    await louezDb.db
      .update(louezDb.apiKeys)
      .set({ confirmSensitive: false })
      .where(orm.eq(louezDb.apiKeys.id, created.id));
    const authorization = `Bearer ${created.key}`;
    const headers = { authorization };
    const id = await reservation("confirmed");

    const viaTool = output(
      await mcpCall(authorization, "reservations_create_signing_link", {
        id,
        documentType: "contract",
      }),
    );
    assert.equal(viaTool.status, "active");
    assert.equal(viaTool.documentVersion, 1);
    assert.deepEqual(viaTool.createdBy, { id: OWNER, name: null }, "the key's owner made it");
    assert.match(String(viaTool.url), new RegExp(`^${TEST_APP_URL}/sign/[A-Za-z0-9_-]{64}$`));

    const viaRest = await openApi(
      "POST",
      `/reservations/${id}/signing-links`,
      { documentType: "contract", locale: "en" },
      headers,
    );
    assert.equal(viaRest.status, 200, await viaRest.clone().text());
    const link = (await viaRest.json()) as Json;
    assert.equal(link.locale, "en");
    assert.deepEqual(Object.keys(link).sort(), Object.keys(viaTool).sort(), "one answer");

    // The newer link closed the agent's.
    const earlier = output(
      await mcpCall(authorization, "reservations_get_signing_link", { id, linkId: viaTool.id }),
    );
    assert.equal(earlier.status, "revoked");
    assert.equal("url" in earlier, false, "the secret is given once");
    const followed = await openApi(
      "GET",
      `/reservations/${id}/signing-links/${link.id}`,
      null,
      headers,
    );
    assert.equal(((await followed.json()) as Json).status, "active");

    // The customer signs on the link's page.
    const links = await import("@louez/api/services/signing-links");
    const token = String(link.url).slice(`${TEST_APP_URL}/sign/`.length);
    const opened = await links.openSigningLink(token);
    assert.ok(opened);
    await links.signWithLink(
      token,
      {
        signerName: "Ada Lovelace",
        image: "data:image/png;base64,iVBORw0KGgo=",
        ip: null,
        signedAt: new Date(Math.floor(Date.now() / 1000) * 1000),
      },
      {
        contentHash: opened.contentHash,
        number: "2031-0001",
        fileName: "contract.pdf",
        fileUrl: `data:application/pdf;base64,${Buffer.from("%PDF signed").toString("base64")}`,
        locale: "en",
      },
      ports.signedDocuments,
    );

    const read = output(await mcpCall(authorization, "reservations_get", { id }));
    const contract = read.contract as Json;
    assert.equal(contract.status, "signed");
    assert.equal(contract.signerName, "Ada Lovelace");
    const [signed] = read.signedDocuments as Json[];
    assert.ok(signed);
    assert.equal(signed.signatureMethod, "signing_link");
    assert.equal(signed.signingLinkId, link.id);

    // The PDF as it was signed: its bytes to the API, its link to an agent.
    const toAgent = output(
      await mcpCall(authorization, "reservations_get_signed_document", {
        id,
        documentId: signed.id,
      }),
    );
    assert.equal(toAgent.contentBase64, null);
    assert.ok(String(toAgent.downloadUrl).includes(`/signed-documents/${signed.id}`));
    const toApi = await openApi(
      "GET",
      `/reservations/${id}/signed-documents/${signed.id}`,
      null,
      headers,
    );
    assert.equal(
      ((await toApi.json()) as Json).contentBase64,
      Buffer.from("%PDF signed").toString("base64"),
    );

    // Signed: no new link, and the used one is not revoked.
    const again = await mcpCall(authorization, "reservations_create_signing_link", {
      id,
      documentType: "contract",
    });
    assert.equal(toolError(again)?.code, "CONTRACT_ALREADY_SIGNED");
    const kept = await openApi(
      "DELETE",
      `/reservations/${id}/signing-links/${link.id}`,
      null,
      headers,
    );
    assert.equal(kept.status, 200, await kept.clone().text());
    assert.equal(((await kept.json()) as Json).status, "used");

    // The page shows the customer: a key that may not read them makes no link.
    const blind = await key({ ...readOnly, reservations: "write", customers: "none" });
    const refused = await mcpCall(blind, "reservations_create_signing_link", {
      id: await reservation("confirmed"),
      documentType: "contract",
    });
    assert.equal(toolError(refused)?.code, "PERMISSION_DENIED");
  });

  test("an agent and the API reopen an inspection to correct it, its signing link closed", async () => {
    const authorization = await key();
    const id = await reservation("ongoing");
    const inspectionId = `rt_inspection_${counter}`;
    await louezDb.db.insert(louezDb.inspections).values({
      id: inspectionId,
      storeId: STORE,
      reservationId: id,
      type: "departure",
      status: "completed",
    });
    const statusOfReport = async () =>
      (
        await louezDb.db.query.inspections.findFirst({
          where: orm.eq(louezDb.inspections.id, inspectionId),
          columns: { status: true },
        })
      )?.status;
    const linkFor = async () =>
      output(
        await mcpCall(authorization, "reservations_create_signing_link", {
          id,
          documentType: "departure_inspection",
        }),
      );
    const linkStatus = async (linkId: unknown) =>
      output(await mcpCall(authorization, "reservations_get_signing_link", { id, linkId })).status;

    const toAgent = await linkFor();
    output(
      await mcpCall(authorization, "reservations_reopen_inspection", {
        id,
        inspectionType: "departure",
      }),
    );
    assert.equal(await statusOfReport(), "draft");
    assert.equal(await linkStatus(toAgent.id), "revoked");

    // Completed again: reopened through the API, its new link closed the same way.
    await louezDb.db
      .update(louezDb.inspections)
      .set({ status: "completed" })
      .where(orm.eq(louezDb.inspections.id, inspectionId));
    const toApi = await linkFor();
    const reopened = await openApi(
      "POST",
      `/reservations/${id}/inspections/departure/reopen`,
      null,
      { authorization },
    );
    assert.equal(reopened.status, 200, await reopened.clone().text());
    assert.deepEqual(await reopened.json(), { ok: true });
    assert.equal(await statusOfReport(), "draft");
    assert.equal(await linkStatus(toApi.id), "revoked");

    // No return inspection: refused alike.
    const missing = await openApi("POST", `/reservations/${id}/inspections/return/reopen`, null, {
      authorization,
    });
    assert.equal(missing.status, 404);
    assert.equal(
      ((await missing.json()) as { data?: { code?: string } }).data?.code,
      "INSPECTION_NOT_FOUND",
    );
    assert.equal(
      toolError(
        await mcpCall(authorization, "reservations_reopen_inspection", {
          id,
          inspectionType: "return",
        }),
      )?.code,
      "INSPECTION_NOT_FOUND",
    );

    // A key that only reads reservations sees no such tool, and the API refuses it.
    const reader = await key(readOnly);
    assert.ok(!(await mcpTools(reader)).includes("reservations_reopen_inspection"));
    const refused = await openApi(
      "POST",
      `/reservations/${id}/inspections/departure/reopen`,
      null,
      { authorization: reader },
    );
    assert.equal(refused.status, 403);
  });

  test("reservations_update and POST /reservations/{id}: one input, one answer, the same codes", async () => {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Dates agent",
      permissions: { ...readOnly, reservations: "write" },
    });
    // Its confirmations off: each call runs at once.
    await louezDb.db
      .update(louezDb.apiKeys)
      .set({ confirmSensitive: false })
      .where(orm.eq(louezDb.apiKeys.id, created.id));
    const authorization = `Bearer ${created.key}`;
    const productId = "rt_dates_product_001";
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Dates kayak",
      price: "10.00",
      pricingMode: "day",
      quantity: 5,
    });
    const start = new Date("2031-06-01T09:00:00.000Z");
    const booked = async (id: string) => {
      // Priced as the checkout prices it: two days at 10.00, no tax.
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "confirmed",
        startDate: start,
        endDate: new Date("2031-06-03T09:00:00.000Z"),
        subtotalAmount: "20.00",
        depositAmount: "0.00",
        totalAmount: "20.00",
        currency: "EUR",
        source: "online",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: id.replace("res", "itm"),
        reservationId: id,
        productId,
        quantity: 1,
        unitPrice: "20.00",
        depositPerUnit: "0.00",
        totalPrice: "20.00",
        productSnapshot: { name: "Dates kayak", description: null, images: [] },
      });
    };
    const viaMcp = "rt_dates_res_mcp_01";
    const viaRest = "rt_dates_res_rst_01";
    await booked(viaMcp);
    await booked(viaRest);
    const arguments_ = { endDate: "2031-06-04T11:00:00+02:00", notifyCustomer: false };

    const byTool = output(
      await mcpCall(authorization, "reservations_update", { id: viaMcp, ...arguments_ }),
    );
    const response = await openApi("POST", `/reservations/${viaRest}`, arguments_, {
      authorization,
    });
    assert.equal(response.status, 200, await response.clone().text());
    const byRest = (await response.json()) as Json;
    for (const answer of [byTool, byRest]) {
      assert.equal(answer.changed, true);
      assert.equal(answer.previousTotal, "20.00");
      assert.equal(answer.totalAmount, "30.00");
      assert.equal(answer.difference, "10.00");
      assert.equal(new Date(String(answer.endDate)).toISOString(), "2031-06-04T09:00:00.000Z");
    }

    // A refusal answers the same code on both.
    const inverted = { endDate: "2031-05-30T09:00:00Z", notifyCustomer: false };
    const toolRefusal = await mcpCall(authorization, "reservations_update", {
      id: viaMcp,
      ...inverted,
    });
    assert.equal(toolError(toolRefusal)?.code, "RESERVATION_WINDOW_INVALID");
    const restRefusal = await openApi("POST", `/reservations/${viaRest}`, inverted, {
      authorization,
    });
    assert.equal(restRefusal.status, 400);
    const restError = (await restRefusal.json()) as { data?: { code?: string } };
    assert.equal(restError.data?.code, "RESERVATION_WINDOW_INVALID");
    // An unknown field is refused, never ignored.
    const extra = await openApi(
      "POST",
      `/reservations/${viaRest}`,
      { ...arguments_, lines: [] },
      { authorization },
    );
    assert.equal(extra.status, 400);

    // A read-only key: refused on both.
    const reader = await key(readOnly);
    const readerTool = await mcpCall(reader, "reservations_update", { id: viaMcp, ...arguments_ });
    assert.equal(toolError(readerTool)?.code, "PERMISSION_DENIED");
    const readerRest = await openApi("POST", `/reservations/${viaRest}`, arguments_, {
      authorization: reader,
    });
    assert.equal(readerRest.status, 403);
  });

  test("reservations_update_delivery_fee and PATCH /reservations/{id}/delivery-fee: one input, one answer, the same codes", async () => {
    const authorization = await key();
    const headers = { authorization };
    const booked = async (values: { outboundMethod?: string } = {}) => {
      const id = `rt_res_${String(++counter).padStart(14, "0")}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "quote",
        startDate: new Date("2031-09-01T09:00:00Z"),
        endDate: new Date("2031-09-03T09:00:00Z"),
        subtotalAmount: "20.00",
        depositAmount: "0.00",
        totalAmount: "35.00",
        deliveryFee: "15.00",
        currency: "EUR",
        outboundMethod: "address",
        deliveryAddress: "8 rue de Siam",
        deliveryDistanceKm: "10.000",
        ...values,
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: id.replace("res", "itm"),
        reservationId: id,
        quantity: 1,
        unitPrice: "20.00",
        depositPerUnit: "0.00",
        totalPrice: "20.00",
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
      return id;
    };
    const [viaMcp, viaRest] = [await booked(), await booked()];

    // Confirmed first, on both: the same preview, then the same answer.
    const offer = { amount: "0.00" };
    const asked = await mcpCall(authorization, "reservations_update_delivery_fee", {
      id: viaMcp,
      ...offer,
    });
    const byTool = output(
      await mcpCall(authorization, "reservations_update_delivery_fee", {
        id: viaMcp,
        ...offer,
        confirmationToken: tokenOf(asked),
      }),
    );
    const path = `/reservations/${viaRest}/delivery-fee`;
    const first = await openApi("PATCH", path, offer, headers);
    assert.equal(first.status, 412);
    const { data } = (await first.json()) as {
      data: { details: { confirmationToken: string } };
    };
    const second = await openApi("PATCH", path, offer, {
      ...headers,
      "louez-confirmation": data.details.confirmationToken,
    });
    assert.equal(second.status, 200, await second.clone().text());
    for (const answer of [byTool, (await second.json()) as Json]) {
      assert.equal(answer.changed, true);
      assert.equal(answer.deliveryFee, "0.00");
      assert.equal(answer.deliveryFeeManual, true);
      assert.equal(answer.totalAmount, "20.00");
      assert.equal(answer.previousDeliveryFee, "15.00");
      assert.equal(answer.previousDeliveryFeeManual, false);
      assert.equal(answer.difference, "-15.00");
      assert.equal(answer.balanceDue, "20.00");
      assert.equal(answer.customerMessage, null);
    }

    // Read back on both, alone and in the list.
    const detail = output(await mcpCall(authorization, "reservations_get", { id: viaRest }));
    assert.deepEqual([detail.deliveryFee, detail.deliveryFeeManual], ["0.00", true]);
    const page = (await (
      await openApi("GET", `/reservations?search=${viaMcp}`, null, headers)
    ).json()) as { items: Json[] };
    assert.deepEqual(
      page.items.map((item) => [item.deliveryFee, item.deliveryFeeManual]),
      [["0.00", true]],
    );

    // A refusal answers the same code on both, before any confirmation.
    const pickedUp = await booked({ outboundMethod: "store" });
    const toolRefusal = await mcpCall(authorization, "reservations_update_delivery_fee", {
      id: pickedUp,
      ...offer,
    });
    assert.equal(toolError(toolRefusal)?.code, "RESERVATION_NOT_DELIVERED");
    const restRefusal = await openApi(
      "PATCH",
      `/reservations/${pickedUp}/delivery-fee`,
      offer,
      headers,
    );
    assert.equal(restRefusal.status, 409);
    assert.match(await restRefusal.text(), /RESERVATION_NOT_DELIVERED/);
    // No amount, or a field it does not know: refused, never guessed.
    for (const body of [{}, { ...offer, distance: 3 }]) {
      assert.equal((await openApi("PATCH", path, body, headers)).status, 400);
    }
  });

  test("an agent and an integration archive, list, read and restore a closed reservation, refused as the dashboard is", async () => {
    const authorization = await key();
    const headers = { authorization };
    const closed = async (number: string, paid: string) => {
      const id = `rt_res_${String(++counter).padStart(14, "0")}`;
      // A fixture, so it may start in any status; 2031, away from the other tests' windows.
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number,
        status: "completed",
        startDate: new Date("2031-03-01T09:00:00Z"),
        endDate: new Date("2031-03-03T09:00:00Z"),
        subtotalAmount: "20.00",
        depositAmount: "0.00",
        totalAmount: "20.00",
      });
      await louezDb.db.insert(louezDb.payments).values({
        id: `rt_pay_${id.slice(-14)}`,
        reservationId: id,
        amount: paid,
        type: "rental",
        method: "cash",
        status: "completed",
      });
      return id;
    };
    const viaMcp = await closed("2031-0101", "20.00");
    const viaRest = await closed("2031-0102", "20.00");
    const owing = await closed("2031-0103", "5.00");
    const open = await reservation("confirmed");

    // Archived over MCP: out of the daily list, in the archive, read by its id.
    const archived = output(await mcpCall(authorization, "reservations_archive", { id: viaMcp }));
    assert.equal(archived.changed, true);
    assert.equal(archived.status, "completed");
    assert.equal(typeof archived.archivedAt, "string");
    assert.ok(String((archived.links as Json).dashboard).includes(viaMcp));
    const again = output(await mcpCall(authorization, "reservations_archive", { id: viaMcp }));
    assert.equal(again.changed, false);

    const archive = output(
      await mcpCall(authorization, "reservations_list", { archived: "only", year: 2031 }),
    );
    assert.deepEqual(
      (archive.items as Json[]).map((item) => item.id),
      [viaMcp],
    );
    const daily = output(
      await mcpCall(authorization, "reservations_list", {
        archived: "exclude",
        status: "completed",
      }),
    );
    assert.ok(!(daily.items as Json[]).some((item) => item.id === viaMcp));
    const read = output(await mcpCall(authorization, "reservations_get", { id: viaMcp }));
    assert.equal(read.archivedAt, archived.archivedAt);
    assert.deepEqual(read.archiveBlockers, []);
    assert.equal(read.rentalPaid, "20.00", "its money reads as it did");
    const years = output(await mcpCall(authorization, "reservations_list_archive_years", {}));
    assert.deepEqual(years.years, [2031]);

    // The dashboard's guards, through MCP: an open status, money still owed.
    const owed = toolError(await mcpCall(authorization, "reservations_archive", { id: owing })) as {
      code?: string;
      details?: { blockers?: string[] };
    };
    assert.equal(owed?.code, "RESERVATION_NOT_ARCHIVABLE");
    assert.deepEqual(owed.details?.blockers, ["balance_due"]);
    const notClosed = toolError(
      await mcpCall(authorization, "reservations_archive", { id: open }),
    ) as { code?: string; details?: { blockers?: string[] } };
    assert.equal(notClosed?.code, "RESERVATION_NOT_ARCHIVABLE");
    assert.deepEqual(notClosed.details?.blockers, ["open_status"]);

    // The same over REST.
    const restArchived = await openApi("POST", `/reservations/${viaRest}/archive`, null, headers);
    assert.equal(restArchived.status, 200);
    assert.equal(((await restArchived.json()) as Json).changed, true);
    const restRefused = await openApi("POST", `/reservations/${owing}/archive`, null, headers);
    assert.equal(restRefused.status, 409);
    const restError = (await restRefused.json()) as {
      data?: { code?: string; details?: { blockers?: string[] } };
    };
    assert.equal(restError.data?.code, "RESERVATION_NOT_ARCHIVABLE");
    assert.deepEqual(restError.data?.details?.blockers, ["balance_due"]);

    const restArchive = (await (
      await openApi("GET", "/reservations?archived=only&year=2031", null, headers)
    ).json()) as { items: Json[] };
    assert.deepEqual(restArchive.items.map((item) => item.id).sort(), [viaMcp, viaRest].sort());
    const restRead = (await (
      await openApi("GET", `/reservations/${viaRest}`, null, headers)
    ).json()) as Json;
    assert.equal(typeof restRead.archivedAt, "string");
    const restYears = (await (
      await openApi("GET", "/reservations/archive/years", null, headers)
    ).json()) as Json;
    assert.deepEqual(restYears.years, [2031]);

    const restored = await openApi("POST", `/reservations/${viaRest}/restore`, null, headers);
    assert.equal(restored.status, 200);
    const restoredBody = (await restored.json()) as Json;
    assert.equal(restoredBody.archivedAt, null);
    assert.equal(restoredBody.status, "completed");
    const mcpRestored = output(
      await mcpCall(authorization, "reservations_restore", { id: viaMcp }),
    );
    assert.equal(mcpRestored.archivedAt, null);

    // A key that may only read reservations writes neither way.
    const reader = await key(readOnly);
    assert.ok(!(await mcpTools(reader)).includes("reservations_archive"));
    const readerTool = await mcpCall(reader, "reservations_archive", { id: viaMcp });
    assert.equal(toolError(readerTool)?.code, "PERMISSION_DENIED");
    const readerRest = await openApi("POST", `/reservations/${viaMcp}/archive`, null, {
      authorization: reader,
    });
    assert.equal(readerRest.status, 403);
    const readerRestore = await openApi("POST", `/reservations/${viaMcp}/restore`, null, {
      authorization: reader,
    });
    assert.equal(readerRestore.status, 403);

    // A key that cannot read payments learns nothing of the money, and does not archive.
    const owedRead = output(await mcpCall(authorization, "reservations_get", { id: owing }));
    assert.deepEqual(owedRead.archiveBlockers, ["balance_due"]);
    const blind = await key({ ...readOnly, reservations: "write", payments: "none" });
    const blindTool = output(await mcpCall(blind, "reservations_get", { id: owing }));
    assert.deepEqual(blindTool.archiveBlockers, []);
    const blindRest = (await (
      await openApi("GET", `/reservations/${owing}`, null, { authorization: blind })
    ).json()) as Json;
    assert.deepEqual(blindRest.archiveBlockers, []);
    const blindArchive = await mcpCall(blind, "reservations_archive", { id: owing });
    assert.equal(toolError(blindArchive)?.code, "PERMISSION_DENIED");
    const blindRestArchive = await openApi("POST", `/reservations/${owing}/archive`, null, {
      authorization: blind,
    });
    assert.equal(blindRestArchive.status, 403);
  });
});
