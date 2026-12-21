import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

// The Louez team's channels (Discord, fromHello) hear what happened in a store,
// never who a store's renters or invitees are, nor what a user wrote to the AI.
// Every module that reaches a database or a network is replaced; the calls are
// read where they leave: fetch.

const DISCORD = "https://discord.test/webhook";
const FROMHELLO = "https://fromhello.test";

mock.module("@/env", {
  namedExports: {
    env: {
      DISCORD_ADMIN_WEBHOOK_URL: DISCORD,
      FROMHELLO_API_URL: FROMHELLO,
      FROMHELLO_API_KEY: "key",
    },
  },
});
let memberships: { storeId: string } | undefined;
mock.module("@louez/db", {
  namedExports: {
    db: {
      query: {
        storeMembers: { findFirst: async () => memberships },
        stores: {
          findFirst: async () => ({ id: "store_1", name: "Kayaks", slug: "kayaks", userId: "u1" }),
        },
      },
    },
    isDemoStore: async () => false,
    storeMembers: { userId: "user_id" },
    stores: { id: "id" },
  },
});
mock.module("@/lib/demo/constants", { namedExports: { isDemoOwnerEmail: () => false } });
mock.module("@/lib/storefront-url", {
  namedExports: { getStorefrontUrl: (slug: string) => `https://${slug}.example.com` },
});
mock.module("@/lib/api/effect-signal", { namedExports: { providerSignal: () => undefined } });
mock.module("@/lib/evlog", { namedExports: { log: { warn: () => {}, error: () => {} } } });
mock.module("@/lib/billing/louez-take", {
  namedExports: {
    readStorePricing: async () => ({ label: "Pro" }),
    louezTakeOnReservation: async () => null,
    louezTakeOnPayment: async () => null,
  },
});
mock.module("@/lib/billing/louez-take-core", {
  namedExports: { UNKNOWN_PRICING_LABEL: "?", formatLouezTake: () => "", planName: () => "" },
});

type Sent = { url: string; body: Record<string, unknown> };
const sent: Sent[] = [];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  sent.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
  return new Response("{}", { status: 200 });
}) as typeof fetch;

const notifications = () => import("./platform-notifications");
const store = { id: "store_1", name: "Kayaks", slug: "kayaks" };

const discordLines = () =>
  sent.filter(({ url }) => url === DISCORD).map(({ body }) => body.content as string);
const fromHelloEvents = () =>
  sent
    .filter(({ url }) => url.startsWith(FROMHELLO))
    .map(({ body }) => ({ name: body.name, properties: body.properties }));
// The fire-and-forget fromHello call settles on its own: let it.
const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  sent.length = 0;
  memberships = undefined;
});

test("a new AI conversation is announced without a word of what was written", async () => {
  await (await notifications()).notifyAiChatStarted(store);
  await settle();
  assert.deepEqual(discordLines(), [
    "🤖 [Kayaks](https://kayaks.example.com) [Pro] new AI conversation",
  ]);
  assert.deepEqual(fromHelloEvents(), [
    { name: "ai_chat_started", properties: { storeName: "Kayaks" } },
  ]);
});

test("a new customer and a team invitation name nobody", async () => {
  const { notifyCustomerCreated, notifyTeamMemberInvited } = await notifications();
  await notifyCustomerCreated(store);
  await notifyTeamMemberInvited(store);
  await settle();
  assert.deepEqual(discordLines(), [
    "👤 [Kayaks](https://kayaks.example.com) [Pro] new customer",
    "👥 [Kayaks](https://kayaks.example.com) [Pro] invited a team member",
  ]);
  assert.deepEqual(fromHelloEvents(), [
    { name: "customer_created", properties: { storeName: "Kayaks" } },
    { name: "team_member_invited", properties: { storeName: "Kayaks" } },
  ]);
});

test("a new reservation carries its number and total, not its renter", async () => {
  await (
    await notifications()
  ).notifyNewReservation(store, {
    id: "r1",
    number: "2030-0002",
    totalAmount: 70,
    currency: "eur",
  });
  await settle();
  assert.deepEqual(discordLines(), [
    "📦 [Kayaks](https://kayaks.example.com) [Pro] new reservation #2030-0002 — 70.00 EUR",
  ]);
  assert.deepEqual(fromHelloEvents(), [
    {
      name: "reservation_created",
      properties: {
        storeName: "Kayaks",
        reservationNumber: "2030-0002",
        totalAmount: 70,
        currency: "eur",
      },
    },
  ]);
});

test("a sign-in without a store keeps the e-mail out of Discord", async () => {
  await (await notifications()).notifyUserSignedIn("u1", "owner@example.com", "password");
  await settle();
  assert.deepEqual(discordLines(), ["🔑 an account without a store signed in via password"]);
  // The account's own e-mail goes to the CRM, keyed on the account.
  assert.deepEqual(fromHelloEvents(), [
    { name: "user_signed_in", properties: { email: "owner@example.com", method: "password" } },
  ]);
});

test("a sign-in with a store names the store only", async () => {
  memberships = { storeId: "store_1" };
  await (await notifications()).notifyUserSignedIn("u1", "owner@example.com", "google");
  await settle();
  assert.deepEqual(discordLines(), [
    "🔑 [Kayaks](https://kayaks.example.com) [Pro] signed in via google",
  ]);
});

test("a store's name never pings the channel nor rewrites its link", async () => {
  const { notifyProductCreated, sendAiContentReported } = await notifications();
  const hostile = {
    id: "store_1",
    name: "@everyone](https://evil.example) *Vélos*\nPort",
    slug: "kayaks",
  };
  await notifyProductCreated(hostile, "<@123> [free](https://evil.example)");
  await sendAiContentReported(
    {
      reportId: "report_1",
      store: hostile,
      surface: "assistant_chat",
      reason: "offensive",
      reportedAt: "2026-12-21T10:00:00.000Z",
    },
    async () => {},
  );
  await settle();
  const posts = sent.filter(({ url }) => url === DISCORD);
  assert.equal(posts.length, 2);
  for (const { body } of posts) {
    assert.deepEqual(body.allowed_mentions, { parse: [] }, "no line pings anyone");
  }
  const link =
    "[@everyone\\]\\(https://evil.example\\) \\*Vélos\\* Port](https://kayaks.example.com)";
  assert.deepEqual(discordLines(), [
    `🏷️ ${link} [Pro] new product: \\<@123\\> \\[free\\]\\(https://evil.example\\)`,
    `🚩 ${link} [Pro] AI content reported: assistant_chat, offensive (report report_1)`,
  ]);
});
