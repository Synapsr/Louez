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
let demoStore = false;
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
    isDemoStore: async () => demoStore,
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
/** The reads of what Louez gets from a transaction. */
const takeReads: string[] = [];
mock.module("@/lib/billing/louez-take", {
  namedExports: {
    readStorePricing: async () => ({ label: "Pro" }),
    louezTakeOnReservation: async () => {
      takeReads.push("reservation");
      return null;
    },
    louezTakeOnPayment: async () => {
      takeReads.push("payment");
      return null;
    },
  },
});
mock.module("@/lib/billing/louez-take-core", {
  namedExports: {
    UNKNOWN_PRICING_LABEL: "?",
    formatLouezTake: () => " · **take**",
    planName: () => "",
  },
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
  takeReads.length = 0;
  memberships = undefined;
  demoStore = false;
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
    "📦 [Kayaks](https://kayaks.example.com) [Pro] new reservation #2030-0002 — 70.00 EUR · **take**",
  ]);
  assert.deepEqual(takeReads, ["reservation"]);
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

const STORE_LINK = "[Kayaks](https://kayaks.example.com) [Pro]";
const STATUS_KINDS = ["confirmed", "rejected", "cancelled", "picked_up", "completed"] as const;

/** Every line of one reservation: its creation, confirmation and payments sent directly. */
async function notifyDirectly(isTest: boolean | undefined) {
  const n = await notifications();
  const flag = isTest === undefined ? undefined : { isTest };
  await n.notifyNewReservation(store, {
    id: "r1",
    number: "2030-0007",
    totalAmount: 120,
    currency: "EUR",
    ...flag,
  });
  await n.notifyReservationConfirmed(store, "2030-0007", flag);
  await n.notifyPaymentReceived(store, "2030-0007", 120, "EUR", "pay_1", flag);
  await n.notifyPaymentFailed(store, "2030-0007", flag);
  await settle();
}

/** Every status change of one reservation, as its outbox rows send them on one channel. */
async function sendEveryStatus(
  channel: "discord" | "fromhello",
  isTest: boolean | undefined,
  beforeSend: () => Promise<void> = async () => {},
) {
  const n = await notifications();
  const outcomes = [];
  for (const kind of STATUS_KINDS) {
    outcomes.push(
      await n.sendPlatformReservationStatus(
        channel,
        kind,
        { store, number: "2030-0007", totalAmount: 120, currency: "EUR", isTest },
        beforeSend,
      ),
    );
  }
  await settle();
  return outcomes;
}

const TEST_STATUS_LINES = [
  `✅ [TEST] ${STORE_LINK} reservation #2030-0007 confirmed`,
  `🚫 [TEST] ${STORE_LINK} reservation #2030-0007 rejected`,
  `❌ [TEST] ${STORE_LINK} reservation #2030-0007 cancelled`,
  `📤 [TEST] ${STORE_LINK} equipment picked up for #2030-0007`,
  `🏁 [TEST] ${STORE_LINK} reservation #2030-0007 completed — 120.00 EUR`,
];

test("a test reservation's direct lines are tagged, with no take, and fromHello hears none", async () => {
  await notifyDirectly(true);
  assert.deepEqual(discordLines(), [
    `📦 [TEST] ${STORE_LINK} new reservation #2030-0007 — 120.00 EUR`,
    `✅ [TEST] ${STORE_LINK} reservation #2030-0007 confirmed`,
    `💰 [TEST] ${STORE_LINK} payment received for #2030-0007 — 120.00 EUR`,
    `⚠️ [TEST] ${STORE_LINK} payment failed for #2030-0007`,
  ]);
  // A test reservation earns Louez nothing: its take is not even read.
  assert.deepEqual(takeReads, []);
  assert.deepEqual(fromHelloEvents(), []);
});

test("an ordinary reservation's direct lines carry no tag, their take, and go to fromHello", async () => {
  for (const isTest of [undefined, false]) {
    sent.length = 0;
    takeReads.length = 0;
    await notifyDirectly(isTest);
    assert.deepEqual(discordLines(), [
      `📦 ${STORE_LINK} new reservation #2030-0007 — 120.00 EUR · **take**`,
      `✅ ${STORE_LINK} reservation #2030-0007 confirmed`,
      `💰 ${STORE_LINK} payment received for #2030-0007 — 120.00 EUR · **take**`,
      `⚠️ ${STORE_LINK} payment failed for #2030-0007`,
    ]);
    assert.deepEqual(takeReads, ["reservation", "payment"]);
    assert.deepEqual(
      fromHelloEvents().map(({ name }) => name),
      ["reservation_created", "reservation_confirmed", "payment_received", "payment_failed"],
    );
  }
});

test("a test reservation's outbox rows go to Discord tagged, and are skipped for fromHello", async () => {
  const n = await notifications();
  const claims: string[] = [];
  const beforeSend = async () => {
    claims.push("beforeSend");
  };
  const reservation = { id: "r1", number: "2030-0007", totalAmount: 120, currency: "EUR" };

  assert.deepEqual(
    await n.sendPlatformReservationCreated(
      "fromhello",
      store,
      { ...reservation, isTest: true },
      beforeSend,
    ),
    { skipped: "test reservation" },
  );
  assert.deepEqual(
    await sendEveryStatus("fromhello", true, beforeSend),
    STATUS_KINDS.map(() => ({ skipped: "test reservation" })),
  );
  assert.deepEqual(claims, [], "nothing claimed for a row that sends nothing");
  assert.deepEqual(sent, []);

  await n.sendPlatformReservationCreated(
    "discord",
    store,
    { ...reservation, isTest: true },
    beforeSend,
  );
  await sendEveryStatus("discord", true, beforeSend);
  assert.deepEqual(discordLines(), [
    `📦 [TEST] ${STORE_LINK} new reservation #2030-0007 — 120.00 EUR`,
    ...TEST_STATUS_LINES,
  ]);
  assert.equal(claims.length, 6);
  assert.deepEqual(takeReads, []);
  assert.deepEqual(fromHelloEvents(), []);
});

test("an ordinary reservation's outbox rows go to Discord untagged and to fromHello", async () => {
  const n = await notifications();
  for (const isTest of [undefined, false]) {
    sent.length = 0;
    takeReads.length = 0;
    assert.equal(
      await n.sendPlatformReservationCreated(
        "fromhello",
        store,
        { id: "r1", number: "2030-0007", totalAmount: 120, currency: "EUR", isTest },
        async () => {},
      ),
      undefined,
    );
    await sendEveryStatus("fromhello", isTest);
    await sendEveryStatus("discord", isTest);
    assert.deepEqual(
      fromHelloEvents().map(({ name }) => name),
      [
        "reservation_created",
        "reservation_confirmed",
        "reservation_rejected",
        "reservation_cancelled",
        "equipment_picked_up",
        "reservation_completed",
      ],
    );
    assert.deepEqual(
      discordLines(),
      TEST_STATUS_LINES.map((line) => line.replace("[TEST] ", "")),
    );
  }
});

test("a demo store's reservation, test or not, reaches neither channel", async () => {
  demoStore = true;
  const n = await notifications();
  const claims: string[] = [];
  const beforeSend = async () => {
    claims.push("beforeSend");
  };
  for (const isTest of [true, false]) {
    await notifyDirectly(isTest);
    for (const channel of ["discord", "fromhello"] as const) {
      assert.deepEqual(
        await n.sendPlatformReservationCreated(
          channel,
          store,
          { id: "r1", number: "2030-0007", totalAmount: 120, isTest },
          beforeSend,
        ),
        { skipped: "demo store" },
      );
      assert.deepEqual(
        await sendEveryStatus(channel, isTest, beforeSend),
        STATUS_KINDS.map(() => ({ skipped: "demo store" })),
      );
    }
  }
  await settle();
  assert.deepEqual(sent, []);
  assert.deepEqual(claims, []);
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
