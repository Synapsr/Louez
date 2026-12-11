import assert from "node:assert/strict";
import { after, before, describe, mock, test } from "node:test";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { apiDependencyUrl } from "./testing/cjs-named-exports";

const SESSION_HEADER = "x-test-session-user";
mock.module(apiDependencyUrl("@louez/auth"), {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@pt.test` } } : null;
        },
      },
    },
  },
});

// Partial returns through the real OpenAPI and MCP handlers: the same
// procedure records, lists and undoes a return on both, with the same rights,
// the same stock refusal and the same replay of an idempotency key.

const OWNER = "pt_owner_user_000001";
const STORE = "pt_store_a_000000001";
const CUSTOMER = "pt_customer_00000001";

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;
type Json = Record<string, unknown>;

describe(
  "partial returns over REST and MCP (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let apiKeys: typeof import("@louez/api/services");
    let orm: typeof import("drizzle-orm");
    let openApi: (
      method: string,
      path: string,
      body: object | null,
      headers: Record<string, string>,
    ) => Promise<Response>;
    let mcpCall: (authorization: string, name: string, args: object) => Promise<ToolResult>;

    const ports = {
      planFeatures: async () => ({ apiAccess: true }),
      runReservationEffects: async () => {},
      insurance: { createContract: async () => null, cancelContract: async () => {} },
      newStores: createTestNewStores(),
      dispatchEffects: () => {},
      storage: createMemoryStorage(),
      urls: createTestUrls(),
      afterCommit: () => {},
      emailConfigured: () => true,
    };

    before(async () => {
      database = await createTestDatabase("api_return_tools");
      louezDb = await import("@louez/db");
      apiKeys = await import("@louez/api/services");
      orm = await import("drizzle-orm");
      const { appRouter } = await import("@louez/api/router");
      const { createExposure } = await import("@louez/api/platform/exposure");
      const { createOpenApiHandler, handleOpenApiRequest } =
        await import("@louez/api/platform/openapi");
      const { handleMcpRequest } = await import("./transports/http");
      const exposure = createExposure(appRouter);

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

      const httpOptions = { ports, procedures: exposure.procedures };
      mcpCall = async (authorization, name, args) => {
        const mcp = new Client({ name: "test", version: "0.0.0" });
        await mcp.connect(
          new StreamableHTTPClientTransport(new URL("http://louez.test/api/mcp"), {
            requestInit: { headers: { authorization } },
            fetch: (url, init) => handleMcpRequest(new Request(url, init), httpOptions),
          }),
        );
        try {
          return await mcp.callTool({ name, arguments: args as Json });
        } finally {
          await mcp.close();
        }
      };

      await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@pt.test" });
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: OWNER,
        name: "Party rentals",
        slug: "pt-store-a",
        settings: {
          reservationMode: "request",
          currency: "EUR",
          pendingBlocksAvailability: true,
          advanceNoticeMinutes: 0,
          minRentalMinutes: 0,
          turnoverBufferMinutes: 0,
        },
      });
      await louezDb.db
        .insert(louezDb.storeMembers)
        .values({ storeId: STORE, userId: OWNER, role: "owner" });
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "ada@pt.test",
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

    /** A key whose confirmations are off: each call runs at once, as the dashboard's. */
    async function key(permissions: Permissions = { ...readOnly, reservations: "write" }) {
      const created = await apiKeys.createApiKey({
        db: louezDb.db,
        storeId: STORE,
        userId: OWNER,
        name: "Returns agent",
        permissions,
      });
      await louezDb.db
        .update(louezDb.apiKeys)
        .set({ confirmSensitive: false })
        .where(orm.eq(louezDb.apiKeys.id, created.id));
      return `Bearer ${created.key}`;
    }

    const output = (result: ToolResult) => {
      assert.notEqual(result.isError, true, JSON.stringify(result.content));
      return result.structuredContent as Json;
    };
    const toolError = (result: ToolResult) =>
      (result.structuredContent as { error?: { code?: string; details?: Json } } | undefined)
        ?.error;

    let counter = 0;
    const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(14, "0")}`;

    /** An ongoing rental of `quantity` chairs, out until tomorrow. */
    async function rental(quantity: number) {
      const productId = nextId("pt_prd");
      await louezDb.db.insert(louezDb.products).values({
        id: productId,
        storeId: STORE,
        name: "Chair",
        price: "5.00",
        pricingMode: "day",
        quantity,
      });
      const id = nextId("pt_res");
      const now = Date.now();
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id.slice(-6),
        status: "ongoing",
        startDate: new Date(now - 86_400_000),
        endDate: new Date(now + 86_400_000),
        subtotalAmount: "25.00",
        depositAmount: "0.00",
        totalAmount: "25.00",
        currency: "EUR",
      });
      const itemId = nextId("pt_itm");
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId: id,
        productId,
        quantity,
        unitPrice: "5.00",
        depositPerUnit: "0.00",
        totalPrice: (5 * quantity).toFixed(2),
        productSnapshot: { name: "Chair", description: null, images: [] },
      });
      return { id, itemId, productId };
    }

    /** Another customer's booking of the same chairs, from an hour from now. */
    async function bookedSince(productId: string, quantity: number) {
      const id = nextId("pt_res");
      const now = Date.now();
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id.slice(-6),
        status: "confirmed",
        startDate: new Date(now + 3_600_000),
        endDate: new Date(now + 12 * 3_600_000),
        subtotalAmount: "5.00",
        depositAmount: "0.00",
        totalAmount: "5.00",
        currency: "EUR",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: nextId("pt_itm"),
        reservationId: id,
        productId,
        quantity,
        unitPrice: "5.00",
        depositPerUnit: "0.00",
        totalPrice: (5 * quantity).toFixed(2),
        productSnapshot: { name: "Chair", description: null, images: [] },
      });
    }

    const emailRows = async (reservationId: string) =>
      (
        await louezDb.db
          .select({ id: louezDb.apiEffects.id })
          .from(louezDb.apiEffects)
          .where(
            orm.and(
              orm.eq(louezDb.apiEffects.type, "reservation.partialReturnEmail"),
              orm.eq(louezDb.apiEffects.reservationId, reservationId),
            ),
          )
      ).length;

    test("REST and MCP record, list and undo a return alike", async () => {
      const authorization = await key();
      const rest = await rental(5);
      const mcp = await rental(5);

      // Recording: REST requires an idempotency key, as MCP's tool lists it required.
      const withoutKey = await openApi(
        "POST",
        `/reservations/${rest.id}/returns`,
        { lines: [{ reservationItemId: rest.itemId, quantity: 2 }] },
        { authorization },
      );
      assert.equal(withoutKey.status, 400);
      assert.equal(
        ((await withoutKey.json()) as { data: { code: string } }).data.code,
        "IDEMPOTENCY_KEY_REQUIRED",
      );

      const body = { lines: [{ reservationItemId: rest.itemId, quantity: 2 }] };
      const recordedRest = await openApi("POST", `/reservations/${rest.id}/returns`, body, {
        authorization,
        "idempotency-key": "rest-return-1",
      });
      assert.equal(recordedRest.status, 200, await recordedRest.clone().text());
      const restAnswer = (await recordedRest.json()) as Json;
      const recordedMcp = output(
        await mcpCall(authorization, "reservations_record_return", {
          id: mcp.id,
          lines: [{ reservationItemId: mcp.itemId, quantity: 2 }],
          idempotencyKey: "mcp-return-1",
        }),
      );
      for (const answer of [restAnswer, recordedMcp]) {
        assert.deepEqual(
          (answer.lines as Json[]).map((line) => [line.quantity, line.returned, line.outstanding]),
          [[5, 2, 3]],
        );
        assert.deepEqual(answer.customerEmail, { status: "queued", to: "ada@pt.test" });
        assert.equal(answer.replayed, false);
        assert.match(String((answer.links as Json).dashboard), /\/dashboard\/reservations\//);
      }

      // The same key again is the same answer, and nothing more is written or sent.
      const replayed = await openApi("POST", `/reservations/${rest.id}/returns`, body, {
        authorization,
        "idempotency-key": "rest-return-1",
      });
      assert.equal(replayed.headers.get("Louez-Replayed"), "true");
      const mcpReplay = output(
        await mcpCall(authorization, "reservations_record_return", {
          id: mcp.id,
          lines: [{ reservationItemId: mcp.itemId, quantity: 2 }],
          idempotencyKey: "mcp-return-1",
        }),
      );
      assert.deepEqual(mcpReplay.recorded, recordedMcp.recorded);
      assert.equal(await emailRows(rest.id), 1);
      assert.equal(await emailRows(mcp.id), 1);

      // Reading: the same returns and lines on both.
      const listedRest = (await (
        await openApi("GET", `/reservations/${rest.id}/returns`, null, { authorization })
      ).json()) as Json;
      const listedMcp = output(
        await mcpCall(authorization, "reservations_list_returns", { id: mcp.id }),
      );
      assert.deepEqual(
        (listedRest.returns as Json[]).map((entry) => [entry.quantity, entry.cancelledAt]),
        [[2, null]],
      );
      assert.deepEqual(
        (listedMcp.returns as Json[]).map((entry) => [entry.quantity, entry.cancelledAt]),
        [[2, null]],
      );

      // Undoing, once the chairs were booked since: the same refusal on both.
      await bookedSince(rest.productId, 1);
      await bookedSince(mcp.productId, 1);
      const restReturnId = String((listedRest.returns as Json[])[0]!.id);
      const mcpReturnId = String((listedMcp.returns as Json[])[0]!.id);
      const refusedRest = await openApi(
        "POST",
        `/reservations/${rest.id}/returns/${restReturnId}/cancel`,
        {},
        { authorization },
      );
      assert.equal(refusedRest.status, 409);
      assert.equal(
        ((await refusedRest.json()) as { data: { code: string } }).data.code,
        "RESERVATION_INSUFFICIENT_CAPACITY",
      );
      const refusedMcp = await mcpCall(authorization, "reservations_cancel_return", {
        id: mcp.id,
        returnId: mcpReturnId,
      });
      assert.equal(toolError(refusedMcp)?.code, "RESERVATION_INSUFFICIENT_CAPACITY");

      // Booking over the stock is a person's to approve, on both.
      const overRest = await openApi(
        "POST",
        `/reservations/${rest.id}/returns/${restReturnId}/cancel`,
        { allowOverbooking: true },
        { authorization },
      );
      assert.equal(
        ((await overRest.json()) as { data: { code: string } }).data.code,
        "APPROVAL_REQUIRED",
      );
      const overMcp = await mcpCall(authorization, "reservations_cancel_return", {
        id: mcp.id,
        returnId: mcpReturnId,
        allowOverbooking: true,
      });
      assert.equal(toolError(overMcp)?.code, "APPROVAL_REQUIRED");

      // With the stock free again, the undo goes through on both, and sends nothing.
      await louezDb.db
        .update(louezDb.reservations)
        .set({ status: "cancelled" })
        .where(orm.eq(louezDb.reservations.status, "confirmed"));
      const undoneRest = (await (
        await openApi(
          "POST",
          `/reservations/${rest.id}/returns/${restReturnId}/cancel`,
          {},
          {
            authorization,
          },
        )
      ).json()) as Json;
      const undoneMcp = output(
        await mcpCall(authorization, "reservations_cancel_return", {
          id: mcp.id,
          returnId: mcpReturnId,
        }),
      );
      for (const answer of [undoneRest, undoneMcp]) {
        assert.ok((answer.cancelled as Json).cancelledAt);
        assert.deepEqual(
          (answer.lines as Json[]).map((line) => [line.returned, line.outstanding]),
          [[0, 5]],
        );
      }
      assert.equal(await emailRows(rest.id), 1);
      assert.equal(await emailRows(mcp.id), 1);
    });

    test("the store turns the receipt off over REST or MCP, by e-mail only, and a return then sends none", async () => {
      const authorization = await key({ ...readOnly, reservations: "write", settings: "write" });
      const listed = output(
        await mcpCall(authorization, "settings_get_customer_notifications", {}),
      );
      assert.deepEqual(
        (listed.events as Json[]).find((entry) => entry.event === "customer_partial_return"),
        {
          event: "customer_partial_return",
          enabled: true,
          email: true,
          sms: false,
          smsOffered: false,
        },
      );

      const smsRefused = await openApi(
        "PATCH",
        "/settings/customer-notifications/customer_partial_return",
        { channel: "sms", enabled: true },
        { authorization },
      );
      assert.equal(smsRefused.status, 400);
      const smsRefusedMcp = await mcpCall(authorization, "settings_update_customer_notification", {
        eventType: "customer_partial_return",
        channel: "sms",
        enabled: true,
      });
      assert.equal(smsRefusedMcp.isError, true);

      const turnedOff = await openApi(
        "PATCH",
        "/settings/customer-notifications/customer_partial_return",
        { channel: "email", enabled: false },
        { authorization },
      );
      assert.equal(turnedOff.status, 200, await turnedOff.clone().text());
      const readBack = output(
        await mcpCall(authorization, "settings_get_customer_notifications", {}),
      );
      assert.equal(
        (readBack.events as Json[]).find((entry) => entry.event === "customer_partial_return")
          ?.email,
        false,
      );

      const { id, itemId } = await rental(2);
      const recorded = output(
        await mcpCall(authorization, "reservations_record_return", {
          id,
          lines: [{ reservationItemId: itemId, quantity: 1 }],
          idempotencyKey: "turned-off-1",
        }),
      );
      assert.deepEqual(recorded.customerEmail, { status: "turned_off", to: null });
      assert.equal(await emailRows(id), 0);

      output(
        await mcpCall(authorization, "settings_update_customer_notification", {
          eventType: "customer_partial_return",
          channel: "email",
          enabled: true,
        }),
      );
    });

    test("a key that may only read reservations lists returns and records none, on both", async () => {
      const authorization = await key(readOnly);
      const { id, itemId } = await rental(3);
      const restRefused = await openApi(
        "POST",
        `/reservations/${id}/returns`,
        { lines: [{ reservationItemId: itemId, quantity: 1 }] },
        { authorization, "idempotency-key": "read-only-1" },
      );
      assert.equal(restRefused.status, 403);
      const mcpRefused = await mcpCall(authorization, "reservations_record_return", {
        id,
        lines: [{ reservationItemId: itemId, quantity: 1 }],
        idempotencyKey: "read-only-2",
      });
      assert.equal(toolError(mcpRefused)?.code, "PERMISSION_DENIED");
      const listed = output(await mcpCall(authorization, "reservations_list_returns", { id }));
      assert.deepEqual(listed.returns, []);
      assert.equal(
        (
          await louezDb.db
            .select()
            .from(louezDb.reservationItemReturns)
            .where(orm.eq(louezDb.reservationItemReturns.reservationId, id))
        ).length,
        0,
      );
    });
  },
);
