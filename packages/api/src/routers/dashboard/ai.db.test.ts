import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestAccessTokens } from "@louez/auth/testing";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { AiContentOrigin } from "../../contracts/ai-content-reports";
import type { ApiEffectSenders } from "../../platform/effects";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "ai-report-test-secret";
// The app's files are served under `/files`: a photo's address leads to its key.
// Read when `@louez/validations` loads, below.
process.env.S3_PUBLIC_URL = "/files";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  // Read by the agent grants' bundles.
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A dashboard session, read from a test header, and an agent's access token
// signed with a test key: Better Auth stays out.
const ISSUER = "https://app.louez.test/api/auth";
const RESOURCE = "https://app.louez.test/api/mcp";
const SESSION_HEADER = "x-test-session-user";
let tokens: Awaited<ReturnType<typeof createTestAccessTokens>>;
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
    verifyMcpAccessToken: (token: string) => tokens.verify(token),
  },
});

// A member reports content an AI made: the report goes to the outbox, one
// row per channel, the Discord one without what the report says; what the
// page names is checked against the store (an AI photo of its products, its
// conversations, the AI's answers); only a person's session reports, the
// input is bounded, and a member is held to the hourly limit on each store.
// Once sent, a report's rows keep none of it, and deleting the account
// forgets the rest. The assistant's conversations are read by their member only.

const OWNER = "rp_owner_user_000001";
const MEMBER = "rp_member_user_00001";
const STRANGER = "rp_stranger_user_001";
const STORE = "rp_store_a_000000001";
const OTHER_STORE = "rp_store_b_000000001";
const CLIENT = "rp_oauth_client_0001";

const MEMBER_CHAT = "rp_chat_member_00001";
const MEMBER_ANSWER = "rp_msg_answer_000001";
const MEMBER_QUESTION = "rp_msg_question_0001";
const OWNER_CHAT = "rp_chat_owner_000001";
const OWNER_ANSWER = "rp_msg_owner_answer1";
const PHONE_CALL = "rp_conv_phone_000001";
const PHONE_ANSWER = "rp_amsg_phone_000001";
const OTHER_STORE_CALL = "rp_conv_other_000001";
const OTHER_STORE_ANSWER = "rp_amsg_other_000001";

const ANSWER = "Your best customer this month is Ada Lovelace, with 4 reservations.";

describe("AI content reports (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let grants: typeof import("../../services/agent-grants");
  let effects: typeof import("../../platform/effects");
  let rateLimits: typeof import("../../platform/rate-limit");
  let reports: typeof import("../../services/ai-content-reports");
  let router: typeof import("./ai").dashboardAiRouter;
  let dispatched: string[][] = [];
  let origins: AiContentOrigin[] = [];

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    aiModel: (origin: AiContentOrigin) => {
      origins.push(origin);
      return origin.surface === "assistant_chat" ? "anthropic/test-model" : null;
    },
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
    transport: "rpc" | "openapi" | "mcp";
    ports: typeof ports;
    receipt: { operationId?: string };
    assistant?: true;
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
        status: louezDb.apiEffects.status,
        payload: louezDb.apiEffects.payload,
      })
      .from(louezDb.apiEffects)
      .orderBy(louezDb.apiEffects.seq);

  /** The e-mail's facts of the last report. */
  async function lastEmail() {
    const rows = await reportRows();
    const email = rows.findLast((row) => (row.payload as { channel?: string }).channel === "email");
    assert.ok(email, "an e-mail row was queued");
    return (email.payload as { report: Record<string, unknown> }).report;
  }

  const counters = () =>
    louezDb.db
      .select({ key: louezDb.apiRateLimits.key })
      .from(louezDb.apiRateLimits)
      .orderBy(louezDb.apiRateLimits.key);

  before(async () => {
    tokens = await createTestAccessTokens({ issuer: ISSUER, audience: RESOURCE });
    database = await createTestDatabase("api_ai_reports");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    grants = await import("../../services/agent-grants");
    effects = await import("../../platform/effects");
    rateLimits = await import("../../platform/rate-limit");
    reports = await import("../../services/ai-content-reports");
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
    await louezDb.db.insert(louezDb.oauthClients).values({
      clientId: CLIENT,
      name: "Claude",
      uri: "https://claude.report.test",
      clientDiscoveryId: "cimd",
      redirectUris: JSON.stringify(["https://client.report.test/callback"]),
    });

    // The assistant's chats: the member's own, and the owner's on the same store.
    await louezDb.db.insert(louezDb.aiChats).values([
      { id: MEMBER_CHAT, storeId: STORE, userId: MEMBER },
      { id: OWNER_CHAT, storeId: STORE, userId: OWNER },
    ]);
    await louezDb.db.insert(louezDb.aiChatMessages).values([
      { id: MEMBER_QUESTION, chatId: MEMBER_CHAT, role: "user", content: "Who rents most?" },
      { id: MEMBER_ANSWER, chatId: MEMBER_CHAT, role: "assistant", content: ANSWER },
      { id: OWNER_ANSWER, chatId: OWNER_CHAT, role: "assistant", content: "Something else." },
    ]);
    // The storefront's conversations with customers: a call on this store, and
    // a chat on the other one.
    await louezDb.db.insert(louezDb.aiAdvisorConversations).values([
      { id: PHONE_CALL, storeId: STORE, channel: "phone" },
      { id: OTHER_STORE_CALL, storeId: OTHER_STORE, channel: "web" },
    ]);
    await louezDb.db.insert(louezDb.aiAdvisorMessages).values([
      { id: PHONE_ANSWER, conversationId: PHONE_CALL, storeId: STORE, role: "assistant" },
      {
        id: OTHER_STORE_ANSWER,
        conversationId: OTHER_STORE_CALL,
        storeId: OTHER_STORE,
        role: "assistant",
      },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    dispatched = [];
    origins = [];
    await louezDb.db.delete(louezDb.apiEffects);
    await louezDb.db.delete(louezDb.apiOperations);
    await louezDb.db.delete(louezDb.apiRateLimits);
  });

  test("a member reads their own conversations with the assistant, in this store only", async () => {
    const chats = async (context: CallContext) =>
      (await orpc.call(router.listChats, {}, { context })).chats.map((chat) => chat.id);
    const messages = (chatId: string, context: CallContext) =>
      orpc.call(router.getChatMessages, { chatId }, { context });

    assert.deepEqual(await chats(session(MEMBER)), [MEMBER_CHAT]);
    assert.deepEqual(await chats(session(OWNER)), [OWNER_CHAT]);
    assert.deepEqual(await chats(session(OWNER, OTHER_STORE)), []);

    const read = await messages(MEMBER_CHAT, session(MEMBER));
    assert.deepEqual(read.messages.map((message) => message.content).sort(), [
      "Who rents most?",
      ANSWER,
    ]);
    // A colleague's conversation, and one's own seen from another store.
    await rejects(messages(OWNER_CHAT, session(MEMBER)), "AI_CHAT_NOT_FOUND");
    await rejects(messages(OWNER_CHAT, session(OWNER, OTHER_STORE)), "AI_CHAT_NOT_FOUND");
    await rejects(chats(session(STRANGER)), "NO_STORE_ACCESS");
  });

  test("a member's report goes to the outbox: the e-mail carries it, Discord only that it came in", async () => {
    const context = session(MEMBER);
    const { reportId } = await report(
      {
        surface: "assistant_chat",
        reason: "offensive",
        comment: "  It named a customer to the wrong person.  ",
        content: ANSWER,
        conversationId: MEMBER_CHAT,
        messageId: MEMBER_ANSWER,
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
        conversationId: MEMBER_CHAT,
        messageId: MEMBER_ANSWER,
        model: "anthropic/test-model",
      },
    );
    assert.deepEqual(origins, [{ surface: "assistant_chat" }]);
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

  test("a chat or an answer the store does not hold for the reporter is dropped, never trusted", async () => {
    const valid = { surface: "assistant_chat", reason: "inaccurate", content: ANSWER };
    for (const [conversationId, messageId] of [
      // Another member's chat on the same store, and its answer.
      [OWNER_CHAT, OWNER_ANSWER],
      // No such chat.
      ["rp_chat_unknown_0001", MEMBER_ANSWER],
      // An answer of another chat, then the member's own question.
      [MEMBER_CHAT, OWNER_ANSWER],
      [MEMBER_CHAT, MEMBER_QUESTION],
      // A customer's conversation named as the assistant's.
      [PHONE_CALL, PHONE_ANSWER],
    ] as const) {
      await report({ ...valid, conversationId, messageId }, session(MEMBER));
      const facts = await lastEmail();
      const expected = conversationId === MEMBER_CHAT ? MEMBER_CHAT : null;
      assert.deepEqual(
        { conversationId: facts.conversationId, messageId: facts.messageId },
        { conversationId: expected, messageId: null },
        `${conversationId} / ${messageId}`,
      );
    }
  });

  test("a customer's conversation is named when it is the store's, with its channel's model", async () => {
    const valid = { surface: "advisor_conversation", reason: "offensive", content: ANSWER };
    await report({ ...valid, conversationId: PHONE_CALL, messageId: PHONE_ANSWER });
    let facts = await lastEmail();
    assert.deepEqual(
      { conversationId: facts.conversationId, messageId: facts.messageId },
      { conversationId: PHONE_CALL, messageId: PHONE_ANSWER },
    );

    // The other store's conversation, from this store: nothing is named, nor
    // its channel.
    await report({ ...valid, conversationId: OTHER_STORE_CALL, messageId: OTHER_STORE_ANSWER });
    facts = await lastEmail();
    assert.deepEqual(
      { conversationId: facts.conversationId, messageId: facts.messageId },
      { conversationId: null, messageId: null },
    );
    assert.deepEqual(origins, [
      { surface: "advisor_conversation", channel: "phone" },
      { surface: "advisor_conversation", channel: null },
    ]);
  });

  test("the advisor's test is stored nowhere: whatever ids the page sends are dropped", async () => {
    await report({
      surface: "advisor_test",
      reason: "other",
      content: ANSWER,
      conversationId: MEMBER_CHAT,
      messageId: MEMBER_ANSWER,
    });
    const facts = await lastEmail();
    assert.equal(facts.conversationId, null);
    assert.equal(facts.messageId, null);
    assert.equal(facts.comment, null);
    assert.equal(facts.model, null, "an unknown model stays null");
  });

  test("a photo is the store's AI photo, by its key or its address: its operation comes from the key", async () => {
    await report({
      surface: "product_photo",
      reason: "inaccurate",
      content: `${STORE}/products/p1-bg.webp`,
    });
    assert.equal((await lastEmail()).content, `${STORE}/products/p1-bg.webp`);
    await report({
      surface: "product_photo",
      reason: "inaccurate",
      content: `/files/${STORE}/products/p1-ai.webp`,
    });
    assert.equal(
      (await lastEmail()).content,
      `${STORE}/products/p1-ai.webp`,
      "the key, not the URL",
    );
    assert.deepEqual(origins, [
      { surface: "product_photo", operation: "remove-background" },
      { surface: "product_photo", operation: "enhance" },
    ]);
  });

  test("a photo that is not an AI photo of the store's products is refused, before the rate limit", async () => {
    for (const content of [
      `${OTHER_STORE}/products/p1-ai.webp`,
      `/files/${OTHER_STORE}/products/p1-ai.webp`,
      `${STORE}/products/p1.webp`,
      `${STORE}/categories/c1-ai.webp`,
      `https://evil.example/files/${STORE}/products/p1-ai.webp`,
      `/files/${STORE}/products/../../${OTHER_STORE}/products/p1-ai.webp`,
      `/elsewhere/${STORE}/products/p1-ai.webp`,
    ]) {
      const refused = await rejects(
        report({ surface: "product_photo", reason: "inaccurate", content }),
        "AI_CONTENT_REPORT_INVALID_PHOTO",
      );
      assert.equal(refused.data.i18nKey, "errors.invalidData", content);
    }
    assert.equal((await reportRows()).length, 0, "nothing was queued");
    assert.deepEqual(await counters(), [], "nothing was counted");
  });

  test("only a store member's own session reports: not a stranger, a key, the assistant or an agent", async () => {
    const valid = { surface: "assistant_chat", reason: "other", content: ANSWER };
    await rejects(
      report(valid, {
        ...session(),
        headers: new Headers({ cookie: `louez_active_store=${STORE}` }),
      }),
      "UNAUTHENTICATED",
    );
    await rejects(report(valid, session(STRANGER)), "NO_STORE_ACCESS");
    // A member of one store who names another in the `Louez-Store` header.
    const member = session(MEMBER);
    member.headers.set("louez-store", OTHER_STORE);
    await rejects(report(valid, member), "NO_STORE_ACCESS");
    // The in-app assistant acts with the person's session: still not the person.
    await rejects(report(valid, { ...session(MEMBER), assistant: true }), "SESSION_ONLY");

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

    // An agent over OAuth, with a write grant over all the owner's stores.
    await grants.saveGrant({
      userId: OWNER,
      clientId: CLIENT,
      terms: { stores: { all: true }, preset: "write", confirmSensitive: false, bundles: [] },
    });
    const grant = await grants.loadActiveGrant({ userId: OWNER, clientId: CLIENT });
    const token = await tokens.sign({
      userId: OWNER,
      clientId: CLIENT,
      grantId: grant?.id ?? null,
    });
    await rejects(
      report(valid, {
        headers: new Headers({ authorization: `Bearer ${token}`, "louez-store": STORE }),
        transport: "mcp",
        ports,
        receipt: {},
      }),
      "SESSION_ONLY",
    );
    assert.equal((await reportRows()).length, 0, "nothing was queued");

    // A cookie naming a store the member is not in is no choice: the report
    // is on their own store, never the other one.
    await report(valid, session(MEMBER, OTHER_STORE));
    assert.deepEqual(
      (await reportRows()).map((row) => row.storeId),
      [STORE, STORE],
    );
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
      { ...valid, conversationId: "c".repeat(65) },
      { ...valid, conversationId: "   " },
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

    // An hour later, the window is a new one.
    await louezDb.db
      .update(louezDb.apiRateLimits)
      .set({ windowStart: orm.sql`window_start - 3600000` });
    await report(valid);
    assert.equal((await reportRows()).length, 26);
  });

  test("once its e-mail went out, a report's row keeps no word of it; a failed one keeps it to retry", async () => {
    await report(
      { surface: "assistant_chat", reason: "offensive", content: ANSWER },
      session(MEMBER),
    );
    const [email, discord] = await reportRows();
    let fail = true;
    const senders = {
      "ai.contentReport": async (payload: { channel: string }) => {
        if (payload.channel === "email" && fail) throw new Error("SMTP down");
      },
    } as unknown as ApiEffectSenders;

    await effects.dispatchEffects([email.id, discord.id], senders);
    let rows = await reportRows();
    assert.deepEqual(
      rows.map((row) => row.status),
      ["failed", "sent"],
    );
    assert.equal((rows[0].payload as { report: { content: string } }).report.content, ANSWER);
    assert.deepEqual(rows[1].payload, {}, "the sent row keeps nothing");

    fail = false;
    await louezDb.db
      .update(louezDb.apiEffects)
      .set({ nextAttemptAt: orm.sql`NOW(3)` })
      .where(orm.eq(louezDb.apiEffects.id, email.id));
    await effects.dispatchEffects([email.id], senders);
    rows = await reportRows();
    assert.equal(rows[0].status, "sent");
    assert.deepEqual(rows[0].payload, {});
  });

  test("deleting an account forgets its reports not sent yet and its counters, nobody else's", async () => {
    const valid = { surface: "advisor_test", reason: "other", content: ANSWER };
    await report(valid, session(MEMBER));
    await report(valid, session(OWNER));
    // A counter whose key `_` in a LIKE would match, were it not escaped.
    const lookalike = reports.aiContentReportRateLimitKey(STORE, MEMBER.replaceAll("_", "x"));
    await louezDb.db
      .insert(louezDb.apiRateLimits)
      .values({ key: lookalike, windowStart: Date.now(), count: 1 });

    await louezDb.db.transaction((tx) => reports.forgetAiContentReporter(tx, MEMBER));

    const rows = await reportRows();
    const left = rows.map((row) => {
      const { channel, report: facts } = row.payload as {
        channel: string;
        report: { userId?: string };
      };
      return `${channel}:${facts.userId ?? "-"}`;
    });
    // The member's Discord line names no one: it stays, as the owner's report.
    assert.deepEqual(left, ["discord:-", `email:${OWNER}`, "discord:-"]);
    assert.deepEqual(
      (await counters()).map((row) => row.key),
      [lookalike, reports.aiContentReportRateLimitKey(STORE, OWNER)].sort(),
    );
  });

  test("the cron deletes the counters whose window is long over, and keeps the others", async () => {
    const now = Date.now();
    await louezDb.db.insert(louezDb.apiRateLimits).values([
      { key: "rp-old", windowStart: now - rateLimits.RATE_LIMIT_RETENTION_MS - 1, count: 3 },
      { key: "rp-day", windowStart: now - 86_400_000, count: 3 },
      { key: "rp-now", windowStart: now, count: 1 },
    ]);
    assert.equal(await rateLimits.pruneRateLimits(now), 1);
    assert.deepEqual(
      (await counters()).map((row) => row.key),
      ["rp-day", "rp-now"],
    );
  });
});
