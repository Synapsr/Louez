import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils", "@louez/validations"]) {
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
          return id ? { user: { id, email: `${id}@report.test` } } : null;
        },
      },
    },
  },
});

// A member reports content an AI made: the report goes to the outbox, one
// row per channel, the Discord one without what the report says; only a
// session reports, the input is bounded, and a member is held to the hourly
// limit on each store.

const OWNER = "rp_owner_user_000001";
const MEMBER = "rp_member_user_00001";
const STRANGER = "rp_stranger_user_001";
const STORE = "rp_store_a_000000001";
const OTHER_STORE = "rp_store_b_000000001";

const ANSWER = "Your best customer this month is Ada Lovelace, with 4 reservations.";

describe("AI content reports (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./ai").dashboardAiRouter;
  let dispatched: string[][] = [];

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    aiModel: (surface: string) => (surface === "assistant_chat" ? "anthropic/test-model" : null),
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: (ids: readonly string[]) => {
      dispatched.push([...ids]);
    },
    storage: {} as never,
    urls: createTestUrls(),
    afterCommit: () => {},
  };

  interface CallContext {
    headers: Headers;
    transport: "rpc" | "openapi";
    ports: typeof ports;
    receipt: { operationId?: string };
  }

  const session = (userId = OWNER, storeId = STORE): CallContext => ({
    headers: new Headers({ [SESSION_HEADER]: userId, cookie: `louez_active_store=${storeId}` }),
    transport: "rpc",
    ports,
    receipt: {},
  });

  const report = (input: Record<string, unknown>, context = session()) =>
    orpc.call(router.reportContent, input as never, { context });

  async function rejects(promise: Promise<unknown>, code: string) {
    let caught: unknown;
    try {
      await promise;
    } catch (error) {
      caught = error;
    }
    assert.ok(caught, `expected ${code}, the call succeeded`);
    const { data, code: httpCode } = caught as { code?: string; data?: { code?: string } };
    assert.equal(data?.code ?? httpCode, code, String(caught));
    return caught as { data: { code: string; retryable: boolean; i18nKey?: string } };
  }

  const reportRows = () =>
    louezDb.db
      .select({
        id: louezDb.apiEffects.id,
        storeId: louezDb.apiEffects.storeId,
        payload: louezDb.apiEffects.payload,
      })
      .from(louezDb.apiEffects)
      .orderBy(louezDb.apiEffects.seq);

  before(async () => {
    database = await createTestDatabase("api_ai_reports");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardAiRouter: router } = await import("./ai"));

    await louezDb.db.insert(louezDb.users).values([
      { id: OWNER, email: "owner@report.test" },
      { id: MEMBER, email: "member@report.test" },
      { id: STRANGER, email: "stranger@report.test" },
    ]);
    await louezDb.db.insert(louezDb.stores).values([
      { id: STORE, userId: OWNER, name: "Vélos du Port", slug: "rp-velos-du-port" },
      { id: OTHER_STORE, userId: OWNER, name: "Kayaks", slug: "rp-kayaks" },
    ]);
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: STORE, userId: MEMBER, role: "member" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    dispatched = [];
    await louezDb.db.delete(louezDb.apiEffects);
    await louezDb.db.delete(louezDb.apiOperations);
    await louezDb.db.delete(louezDb.apiRateLimits);
  });

  test("a member's report goes to the outbox: the e-mail carries it, Discord only that it came in", async () => {
    const context = session(MEMBER);
    const { reportId } = await report(
      {
        surface: "assistant_chat",
        reason: "offensive",
        comment: "  It named a customer to the wrong person.  ",
        content: ANSWER,
        conversationId: "chat_123",
        messageId: "msg_456",
      },
      context,
    );
    assert.ok(reportId);

    const rows = await reportRows();
    assert.equal(rows.length, 2);
    assert.deepEqual(dispatched, [rows.map((row) => row.id)], "both rows are sent at once");
    for (const row of rows) assert.equal(row.storeId, STORE);

    const [email, discord] = rows.map((row) => row.payload as Record<string, unknown>);
    const store = { id: STORE, name: "Vélos du Port", slug: "rp-velos-du-port" };
    const emailReport = email.report as Record<string, unknown>;
    assert.equal(email.channel, "email");
    assert.equal(typeof emailReport.reportedAt, "string");
    assert.deepEqual(
      { ...emailReport, reportedAt: "" },
      {
        reportId,
        store,
        surface: "assistant_chat",
        reason: "offensive",
        reportedAt: "",
        userId: MEMBER,
        reporterEmail: `${MEMBER}@report.test`,
        content: ANSWER,
        comment: "It named a customer to the wrong person.",
        conversationId: "chat_123",
        messageId: "msg_456",
        model: "anthropic/test-model",
      },
    );
    assert.deepEqual(discord, {
      channel: "discord",
      report: {
        reportId,
        store,
        surface: "assistant_chat",
        reason: "offensive",
        reportedAt: emailReport.reportedAt,
      },
    });
    assert.ok(!JSON.stringify(discord).includes("Ada"), "Discord never gets the content");

    // The write's operation row: who reported, on which store, naming the report.
    const [operation] = await louezDb.db
      .select({
        storeId: louezDb.apiOperations.storeId,
        userId: louezDb.apiOperations.userId,
        targetId: louezDb.apiOperations.targetId,
      })
      .from(louezDb.apiOperations);
    assert.deepEqual(operation, {
      storeId: STORE,
      userId: MEMBER,
      targetId: reportId,
    });
  });

  test("a photo's report without comment or ids keeps them null, and an unknown model too", async () => {
    await report({
      surface: "product_photo",
      reason: "inaccurate",
      comment: "   ",
      content: "https://files.test/stores/rp/products/enhanced.png",
    });
    const [email] = await reportRows();
    const facts = (email.payload as { report: Record<string, unknown> }).report;
    assert.equal(facts.comment, null);
    assert.equal(facts.conversationId, null);
    assert.equal(facts.messageId, null);
    assert.equal(facts.model, null);
  });

  test("only a store member's session reports: no session, a stranger, an API key", async () => {
    const valid = { surface: "assistant_chat", reason: "other", content: ANSWER };
    await rejects(
      report(valid, {
        ...session(),
        headers: new Headers({ cookie: `louez_active_store=${STORE}` }),
      }),
      "UNAUTHENTICATED",
    );
    await rejects(report(valid, session(STRANGER)), "NO_STORE_ACCESS");

    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Agent",
      // Every right a key can hold: still not a session.
      permissions: {
        reservations: "write",
        products: "write",
        customers: "write",
        categories: "write",
        payments: "write",
        analytics: "read",
        settings: "write",
        online_store: "write",
        integrations: "write",
        team: "write",
        billing: "write",
      },
    });
    await rejects(
      report(valid, {
        headers: new Headers({ authorization: `Bearer ${created.key}` }),
        transport: "openapi",
        ports,
        receipt: {},
      }),
      "SESSION_ONLY",
    );
    assert.equal((await reportRows()).length, 0, "nothing was queued");
  });

  test("the input is checked: a known surface and reason, some content, bounded lengths", async () => {
    const valid = { surface: "assistant_chat", reason: "offensive", content: ANSWER };
    for (const input of [
      { ...valid, surface: "storefront" },
      { ...valid, reason: "spam" },
      { ...valid, content: "   " },
      { ...valid, content: "a".repeat(4001) },
      { ...valid, comment: "a".repeat(1001) },
      { ...valid, messageId: "m".repeat(65) },
    ]) {
      await rejects(report(input), "BAD_REQUEST");
    }
    assert.equal((await reportRows()).length, 0, "nothing was queued");
    // At the bounds, it goes through.
    await report({ ...valid, content: "a".repeat(4000), comment: "b".repeat(1000) });
    assert.equal((await reportRows()).length, 2);
  });

  test("a member sends 10 reports an hour on a store: the 11th waits, others are not held", async () => {
    const valid = { surface: "advisor_test", reason: "other", content: ANSWER };
    for (let sent = 0; sent < 10; sent += 1) await report(valid);

    const refused = await rejects(report(valid), "AI_CONTENT_REPORT_LIMIT");
    assert.equal(refused.data.retryable, true);
    assert.equal(refused.data.i18nKey, "errors.tooManyRequests");
    assert.equal((await reportRows()).length, 20, "the refused report queued nothing");

    // Another member, and the same member on another store, have their own counts.
    await report(valid, session(MEMBER));
    await report(valid, session(OWNER, OTHER_STORE));
    assert.equal((await reportRows()).length, 24);
  });
});
