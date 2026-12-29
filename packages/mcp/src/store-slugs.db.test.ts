import assert from "node:assert/strict";
import { after, before, describe, mock, test } from "node:test";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import { createTestAccessTokens } from "@louez/auth/testing";
import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { apiDependencyUrl } from "./testing/cjs-named-exports";

// A web address another store holds, through the real MCP and OpenAPI
// handlers: stores_create and online_store_update_slug answer
// STORE_SLUG_TAKEN with free addresses close to it, in the text a model reads
// and in the structured error, and say nothing of the store that holds it.

const ISSUER = "https://app.louez.test/api/auth";
const RESOURCE = "https://app.louez.test/api/mcp";

let tokens: Awaited<ReturnType<typeof createTestAccessTokens>>;
mock.module(apiDependencyUrl("@louez/auth"), {
  namedExports: {
    auth: {},
    authInstance: { api: { getSession: async () => null } },
    verifyMcpAccessToken: (token: string) => tokens.verify(token),
  },
});

const OWNER = "ss_owner_user_000001";
const STORE = "ss_store_a_000000001";
const HOLDER = "ss_holder_user_00001";
const HOLDER_STORE = "ss_store_holder_0001";
const HOLDER_SECOND_STORE = "ss_store_holder_0002";
const HOLDER_EMAIL = "holder@ss.test";
const HOLDER_NAME = "Holder Hidden Rentals";
const TAKEN = "ss-taken";
/** Taken too: the first address a suggestion would be. */
const TAKEN_NEXT = "ss-taken-2";
const CLIENT = "https://claude.ss.test/oauth/client.json";

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;
interface SlugTakenError {
  code?: string;
  details?: { slug?: string; suggestions?: unknown };
}

describe(
  "a taken web address over MCP and OpenAPI (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let grants: typeof import("@louez/api/services/agent-grants");
    let apiKeys: typeof import("@louez/api/services");
    let handleMcpRequest: typeof import("./transports/http").handleMcpRequest;
    let httpOptions: import("./transports/http").McpHttpOptions;
    let openApi: (path: string, body: object, authorization: string) => Promise<Response>;

    const ports = {
      planFeatures: async () => ({ apiAccess: true }),
      runReservationEffects: async () => {},
      insurance: { createContract: async () => null, cancelContract: async () => {} },
      newStores: createTestNewStores(),
      dispatchEffects: () => {},
      storage: createMemoryStorage(),
      urls: createTestUrls(),
      afterCommit: () => {},
    };

    before(async () => {
      tokens = await createTestAccessTokens({ issuer: ISSUER, audience: RESOURCE });
      database = await createTestDatabase("mcp_store_slugs");
      louezDb = await import("@louez/db");
      grants = await import("@louez/api/services/agent-grants");
      apiKeys = await import("@louez/api/services");
      const { appRouter } = await import("@louez/api/router");
      const { createExposure } = await import("@louez/api/platform/exposure");
      const { createOpenApiHandler, handleOpenApiRequest } =
        await import("@louez/api/platform/openapi");
      ({ handleMcpRequest } = await import("./transports/http"));
      const exposure = createExposure(appRouter);
      httpOptions = { ports, procedures: exposure.procedures };
      const openApiHandler = createOpenApiHandler(exposure.router);
      openApi = async (path, body, authorization) =>
        (await handleOpenApiRequest(
          openApiHandler,
          new Request(`http://louez.test/api/v1${path}`, {
            method: "POST",
            headers: { "content-type": "application/json", authorization },
            body: JSON.stringify(body),
          }),
          { ports },
        )) ?? new Response(null, { status: 404 });

      await louezDb.db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@ss.test" },
        { id: HOLDER, email: HOLDER_EMAIL, name: "Holder Person" },
      ]);
      await louezDb.db.insert(louezDb.stores).values([
        { id: STORE, userId: OWNER, name: "Brest Surf", slug: "ss-brest-surf" },
        { id: HOLDER_STORE, userId: HOLDER, name: HOLDER_NAME, slug: TAKEN },
        { id: HOLDER_SECOND_STORE, userId: HOLDER, name: HOLDER_NAME, slug: TAKEN_NEXT },
      ]);
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: HOLDER_STORE, userId: HOLDER, role: "owner" },
        { storeId: HOLDER_SECOND_STORE, userId: HOLDER, role: "owner" },
      ]);
      await louezDb.db.insert(louezDb.oauthClients).values({
        clientId: CLIENT,
        name: "Claude",
        clientDiscoveryId: "cimd",
        redirectUris: JSON.stringify(["https://claude.ss.test/callback"]),
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /** An assistant with "Read and edit" rights on all the owner's stores. */
    async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
      const { id: grantId } = await grants.saveGrant({
        userId: OWNER,
        clientId: CLIENT,
        terms: {
          stores: { all: true },
          preset: "write",
          confirmSensitive: true,
          bundles: ["daily", "settings"],
        },
      });
      const authorization = `Bearer ${await tokens.sign({ userId: OWNER, clientId: CLIENT, grantId })}`;
      const client = new Client({ name: "test", version: "0.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(RESOURCE), {
          requestInit: { headers: { authorization } },
          fetch: (url, init) => handleMcpRequest(new Request(url, init), httpOptions),
        }),
      );
      try {
        return await client.callTool({ name, arguments: args });
      } finally {
        await client.close();
      }
    }

    /** The refusal names free addresses, and nothing of who holds the one asked. */
    const assertSlugTaken = (error: SlugTakenError | undefined, seen: string) => {
      assert.equal(error?.code, "STORE_SLUG_TAKEN", seen);
      assert.equal(error?.details?.slug, TAKEN);
      // Free ones only: the next address, taken too, is left out.
      const suggestions = error?.details?.suggestions;
      assert.deepEqual(suggestions, [`${TAKEN}-3`, `${TAKEN}-4`, `${TAKEN}-5`], seen);
      for (const secret of [
        HOLDER,
        HOLDER_STORE,
        HOLDER_SECOND_STORE,
        HOLDER_EMAIL,
        HOLDER_NAME,
        "Holder Person",
      ]) {
        assert.ok(!seen.includes(secret), `the answer names the holder: ${secret}`);
      }
      return suggestions;
    };

    const mcpSlugTaken = (result: ToolResult) => {
      assert.equal(result.isError, true);
      const error = (result.structuredContent as { error?: SlugTakenError } | undefined)?.error;
      const suggestions = assertSlugTaken(error, JSON.stringify(result));
      const text = result.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("\n");
      assert.match(text, /code: STORE_SLUG_TAKEN/);
      // The text a model reads holds the suggestions too, in its details.
      const details = text.split("\n").find((line) => line.startsWith("details: "));
      assert.ok(details, text);
      assert.deepEqual(JSON.parse(details.slice("details: ".length)), {
        slug: TAKEN,
        suggestions,
      });
    };

    test("stores_create", async () => {
      mcpSlugTaken(
        await callTool("stores_create", {
          name: "Brest Paddle",
          slug: TAKEN,
          country: "FR",
          currency: "EUR",
        }),
      );
    });

    test("online_store_update_slug, and its OpenAPI route", async () => {
      mcpSlugTaken(await callTool("online_store_update_slug", { storeId: STORE, slug: TAKEN }));

      const key = await apiKeys.createApiKey({
        db: louezDb.db,
        storeId: STORE,
        userId: OWNER,
        name: "Settings agent",
        permissions: {
          reservations: "read",
          products: "read",
          customers: "read",
          categories: "read",
          payments: "read",
          analytics: "read",
          settings: "write",
          online_store: "write",
        },
      });
      const response = await openApi("/online-store/slug", { slug: TAKEN }, `Bearer ${key.key}`);
      assert.equal(response.status, 409);
      const body = await response.text();
      assertSlugTaken((JSON.parse(body) as { data?: SlugTakenError }).data, body);
    });
  },
);
