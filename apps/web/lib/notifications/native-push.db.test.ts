import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { eq, sql } from "drizzle-orm";
import webpush from "web-push";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import { DEFAULT_NOTIFICATION_SETTINGS } from "@louez/types";

import type { PushPayload } from "@/lib/push/client";
import { buildAdminNativePushPayload, buildAdminPushPayload } from "@/lib/push/notifications";

import type { DispatchNotificationDeps, NotificationContext } from "./dispatcher";

// The real dispatcher, including its outbox path. Only the providers are fakes.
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

const browsers: PushPayload[] = [];

const context: NotificationContext = {
  actor: "customer",
  store: { id: "store-a", name: "Vélos", settings: { country: "FR", currency: "EUR" } },
  reservation: {
    id: "res-1",
    number: "R-1",
    startDate: new Date("2027-01-03"),
    endDate: new Date("2027-01-06"),
    totalAmount: 100,
  },
  customer: { firstName: "Anne", lastName: "Dubois", email: "private@example.test" },
};
const deps: DispatchNotificationDeps = {
  sendAdminEventEmail: async () => ({ sent: false }),
  sendAdminSms: async () => ({ success: false }),
  planDispatch: async () => ({ send: true, emailOnly: false, mark: null }),
};

function device(id: string, userId = "alice") {
  return {
    id,
    userId,
    sessionId: `${userId}-session`,
    installationId: `installation-${id}`,
    token: `ExpoPushToken[device-${id}]`,
    appVersion: "1.0",
    platform: "ios" as const,
  };
}

const SEND_URL = "https://exp.host/--/api/v2/push/send";
const RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

type Message = { to: string; title: string; body: string; data: unknown };
const requests: { url: string; options: RequestInit; messages: Message[] }[] = [];
const receiptRequests: string[][] = [];
let respond: (messages: Message[]) => Response;
let respondReceipts: (ids: string[]) => Response;

describe("native push delivery", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let env: typeof import("@/env").env;
  let schema: typeof import("@louez/db");
  let dispatcher: typeof import("./dispatcher");

  before(async () => {
    database = await createTestDatabase("native_dispatch");
    ({ env } = await import("@/env"));
    Reflect.set(env, "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "public");
    mock.method(webpush, "setVapidDetails", () => {});
    mock.method(webpush, "sendNotification", async (_target: unknown, payload: string) => {
      browsers.push(JSON.parse(payload));
    });
    schema = await import("@louez/db");
    dispatcher = await import("./dispatcher");
    const { db, users, sessions, stores, storeMembers, pushSubscriptions, reservations } = schema;
    await db.insert(users).values([
      { id: "alice", email: "alice@example.test" },
      { id: "bob", email: "bob@example.test" },
      { id: "carol", email: "carol@example.test" },
      { id: "dave", email: "dave@example.test" },
    ]);
    const day = 24 * 60 * 60 * 1000;
    await db.insert(sessions).values(
      ["alice", "bob", "carol", "dave"].map((userId) => ({
        id: `${userId}-session`,
        token: `${userId}-token`,
        userId,
        // Dave's session expired without a sign-out.
        expiresAt: new Date(Date.now() + (userId === "dave" ? -day : day)),
      })),
    );
    await db.insert(stores).values([
      { id: "store-a", name: "Vélos", slug: "velos", userId: "alice" },
      { id: "store-b", name: "Skis", slug: "skis", userId: "alice" },
    ]);
    await db.insert(storeMembers).values([
      { userId: "alice", storeId: "store-a", role: "owner" },
      { userId: "bob", storeId: "store-a", role: "member" },
      { userId: "alice", storeId: "store-b", role: "owner" },
      { userId: "carol", storeId: "store-b", role: "member" },
      { userId: "dave", storeId: "store-a", role: "member" },
    ]);
    // Requests waiting for an answer, for the app icon badge. Fixtures written
    // directly: the push only counts them.
    const reservation = (id: string, storeId: string, status: "pending" | "confirmed") => ({
      id,
      storeId,
      customerId: "customer",
      number: id,
      status,
      startDate: new Date("2027-01-03"),
      endDate: new Date("2027-01-06"),
      subtotalAmount: "10.00",
      depositAmount: "0.00",
      totalAmount: "10.00",
    });
    await db.insert(reservations).values([
      reservation("a-1", "store-a", "pending"),
      reservation("a-2", "store-a", "pending"),
      reservation("a-3", "store-a", "confirmed"),
      reservation("b-1", "store-b", "pending"),
      // The dashboard counts a member's test request too.
      { ...reservation("b-2", "store-b", "pending"), isTest: true },
    ]);
    await db.insert(pushSubscriptions).values({
      userId: "alice",
      storeId: "store-a",
      endpoint: "https://example.test",
      endpointHash: "web",
      p256dh: "key",
      auth: "auth",
    });
    mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
      if (url === RECEIPTS_URL) {
        const { ids } = JSON.parse(String(options.body)) as { ids: string[] };
        receiptRequests.push(ids);
        return respondReceipts(ids);
      }
      const messages: Message[] = JSON.parse(String(options.body));
      requests.push({ url, options, messages });
      return respond(messages);
    });
  });
  after(async () => {
    mock.restoreAll();
    await schema?.db.$client.end();
    await database?.drop();
  });
  beforeEach(async () => {
    Reflect.set(env, "VAPID_PRIVATE_KEY", undefined);
    Reflect.set(env, "EXPO_ACCESS_TOKEN", "test-expo-access");
    browsers.length = requests.length = receiptRequests.length = 0;
    let ticket = 0;
    respond = (messages) =>
      Response.json({ data: messages.map(() => ({ status: "ok", id: `ticket-${ticket++}` })) });
    respondReceipts = () => Response.json({ data: {} });
    await schema.db.delete(schema.nativePushTokens);
    await schema.db.delete(schema.apiEffects);
  });

  const dispatch = () => dispatcher.dispatchNotification("reservation_new", context, deps);
  const outbox = (beforeSend = async () => {}, deliveryKey?: string) =>
    dispatcher.sendStoreNotificationChannel(
      "reservation_new",
      context,
      "push",
      beforeSend,
      deliveryKey,
    );

  test("with no VAPID keys, every member's phone gets the store's localized event once", async () => {
    await schema.db.insert(schema.nativePushTokens).values([
      device("owner"),
      { ...device("member", "bob"), platform: "android" },
      device("member-ios", "bob"),
      // A second phone of the owner, registered from another store: phones are per user.
      device("other"),
      // Not a member of this store.
      device("outsider", "carol"),
      // A member whose session expired: the phone is signed out.
      device("expired", "dave"),
    ]);
    assert.equal((await dispatch()).push.sent, true);
    assert.equal(requests.length, 1);
    const { url, options, messages } = requests[0];
    assert.equal(url, SEND_URL);
    assert.equal(options.method, "POST");
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer test-expo-access");
    assert.ok(options.signal instanceof AbortSignal);
    const { title, body } = buildAdminPushPayload("reservation_new", context, "fr")!;
    const shared = {
      title,
      // A request keeps the web push's body; it waits a day for a phone out of reach.
      body,
      ttl: 24 * 60 * 60,
      sound: "default",
      data: {
        event: "reservation_new",
        storeId: "store-a",
        url: "/dashboard/reservations/res-1?store=store-a",
      },
    };
    // The icon shows each recipient's requests over all their stores (iOS only).
    assert.deepEqual(
      messages.sort((a, b) => a.to.localeCompare(b.to)),
      [
        { ...shared, to: device("member-ios").token, threadId: "store-a", badge: 2 },
        { ...shared, to: device("member").token, channelId: "reservations" },
        { ...shared, to: device("other").token, threadId: "store-a", badge: 4 },
        { ...shared, to: device("owner").token, threadId: "store-a", badge: 4 },
      ],
    );
    assert.deepEqual(browsers, []);
  });

  test("an opted-in payment uses the same link for web and native without an Expo access token", async () => {
    await schema.db.insert(schema.nativePushTokens).values(device("phone"));
    Reflect.set(env, "VAPID_PRIVATE_KEY", "private");
    Reflect.set(env, "EXPO_ACCESS_TOKEN", undefined);
    const { log } = await import("@/lib/evlog");
    const warn = mock.method(log, "warn", () => {});
    const notificationSettings = {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      payment_received: { email: false, sms: false, discord: false, push: true },
    };
    const payment = { ...context, store: { ...context.store, notificationSettings } };
    const result = await dispatcher.dispatchNotification("payment_received", payment, deps);
    assert.equal(result.push.sent, true);
    assert.equal(new Headers(requests[0].options.headers).has("authorization"), false);
    assert.deepEqual(requests[0].messages[0].data, {
      storeId: context.store.id,
      event: "payment_received",
      url: browsers[0].url,
    });
    // The browser shows who paid; the phone's lock screen does not.
    const native = buildAdminNativePushPayload("payment_received", payment, "fr")!;
    assert.equal(requests[0].messages[0].body, native.body);
    assert.ok(browsers[0].body.includes("Anne Dubois"));
    assert.ok(!requests[0].messages[0].body.includes("Anne"));
    // The app is in use without the token: said once, not on every push.
    await dispatcher.dispatchNotification("payment_received", payment, deps);
    const { collectNativePushReceipts } = await import("@/lib/push/expo");
    await collectNativePushReceipts();
    const missing = warn.mock.calls.filter((call) =>
      call.arguments.some((argument: unknown) =>
        String(argument).startsWith("EXPO_ACCESS_TOKEN is not set"),
      ),
    );
    assert.equal(missing.length, 1);
    warn.mock.restore();
  });

  test("disabled events, test reservations and demo stores never push", async () => {
    await schema.db.insert(schema.nativePushTokens).values(device("owner"));
    await dispatcher.dispatchNotification("reservation_confirmed", context, deps);
    const off = {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      reservation_new: { ...DEFAULT_NOTIFICATION_SETTINGS.reservation_new, push: false },
    };
    await dispatcher.dispatchNotification(
      "reservation_new",
      { ...context, store: { ...context.store, notificationSettings: off } },
      deps,
    );
    await dispatcher.dispatchNotification("reservation_new", context, {
      ...deps,
      planDispatch: async () => ({ send: true, emailOnly: true, mark: null }),
    });
    await dispatcher.dispatchNotification("reservation_new", context, {
      ...deps,
      isDemoStore: async () => true,
    });
    assert.equal(requests.length, 0);
  });

  test("each outbox batch checks its claim and only an unregistered phone is removed", async () => {
    const { db, nativePushTokens } = schema;
    await db.insert(nativePushTokens).values(
      Array.from({ length: 101 }, (_, i) => ({
        ...device(String(i)),
        failureCount: i === 0 ? 0 : i === 2 ? 1 : 2,
      })),
    );
    respond = (messages) =>
      Response.json({
        data: messages.map(({ to }) => {
          if (to === device("0").token)
            return { status: "error", details: { error: "DeviceNotRegistered" } };
          if (to === device("1").token || to === device("2").token)
            return { status: "error", details: { error: "MessageRateExceeded" } };
          return { status: "ok", id: `ticket-${to}` };
        }),
      });
    let claims = 0;
    // The rate-limited phones are still owed it: the row is retried.
    await assert.rejects(
      outbox(async () => {
        claims++;
      }),
      /Expo rejected one or more notifications/,
    );
    assert.equal(claims, 2);
    assert.deepEqual(
      requests.map((r) => r.messages.length),
      [100, 1],
    );
    const rows = await db.select().from(nativePushTokens);
    // A rate limit says nothing about the phone: it stays, its refusal counted.
    assert.equal(rows.length, 100);
    assert.ok(rows.every((r) => r.id !== "0"));
    assert.equal(rows.find((r) => r.id === "1")?.failureCount, 3);
    assert.equal(rows.find((r) => r.id === "2")?.failureCount, 2);
    assert.equal(rows.filter((r) => r.lastSuccessAt && r.failureCount === 0).length, 98);
    // The accepted pushes wait for their receipts.
    assert.equal((await db.select().from(schema.nativePushTickets)).length, 98);
  });

  test("a failed batch is retried without expiring phones", async () => {
    const { db, nativePushTokens } = schema;
    await db.insert(nativePushTokens).values({ ...device("phone"), failureCount: 2 });
    respond = () => Response.json({ data: [] });
    await assert.rejects(outbox(), /Expo push request failed/);
    respond = () => new Response("private provider details", { status: 503 });
    await assert.rejects(outbox(), /Expo push request failed/);
    respond = () => {
      throw new Error("private provider details");
    };
    Reflect.set(env, "VAPID_PRIVATE_KEY", "private");
    // The browser got it, the phone is still owed it: the row is retried.
    await assert.rejects(outbox(), /Expo push request failed/);
    assert.deepEqual(browsers, [buildAdminPushPayload("reservation_new", context, "fr")]);
    const [row] = await db.select().from(nativePushTokens).where(eq(nativePushTokens.id, "phone"));
    assert.equal(row.failureCount, 2);
    assert.equal(row.lastSuccessAt, null);
  });

  test("an outbox retry sends only to the provider that failed", async () => {
    const { db, apiEffects, nativePushTokens } = schema;
    await db.insert(nativePushTokens).values(device("phone"));
    await db.insert(apiEffects).values({
      id: "effect-1",
      storeId: context.store.id,
      type: "reservation.storeNotification",
      payload: { channel: "push" },
    });
    Reflect.set(env, "VAPID_PRIVATE_KEY", "private");
    respond = () => new Response("unavailable", { status: 503 });
    await assert.rejects(outbox(undefined, "effect-1"), /Expo push request failed/);
    assert.equal(browsers.length, 1);
    respond = (messages) => Response.json({ data: messages.map(() => ({ status: "ok" })) });
    await outbox(undefined, "effect-1");
    assert.equal(browsers.length, 1, "the browser that got it is not sent it again");
    assert.equal(requests.length, 2);
    // Both reached: a further run sends nothing.
    await outbox(undefined, "effect-1");
    assert.equal(browsers.length, 1);
    assert.equal(requests.length, 2);
    // The other way round: the phone that got it is not sent it again.
    await db.insert(apiEffects).values({
      id: "effect-2",
      storeId: context.store.id,
      type: "reservation.storeNotification",
      payload: { channel: "push" },
    });
    mock.method(webpush, "sendNotification", async () => {
      throw Object.assign(new Error("unavailable"), { statusCode: 503 });
    });
    await assert.rejects(outbox(undefined, "effect-2"), /Push failed/);
    assert.equal(requests.length, 3);
    mock.method(webpush, "sendNotification", async (_target: unknown, payload: string) => {
      browsers.push(JSON.parse(payload));
    });
    await outbox(undefined, "effect-2");
    assert.equal(requests.length, 3);
    assert.equal(browsers.length, 2);
  });

  const effect = async (id: string) => {
    await schema.db.insert(schema.apiEffects).values({
      id,
      storeId: context.store.id,
      type: "reservation.storeNotification",
      payload: { channel: "push" },
    });
    return id;
  };
  const recipients = () => requests.flatMap((r) => r.messages.map((m) => m.to)).sort();

  test("a retry sends only to the phones still owed the push, never twice to the others", async () => {
    const { db, nativePushTokens, nativePushDeliveries, pushDeliveries } = schema;
    await db.insert(nativePushTokens).values([device("ok"), device("limited"), device("gone")]);
    const key = await effect("effect-phones");
    const verdicts: Record<string, object> = {
      [device("limited").token]: { status: "error", details: { error: "MessageRateExceeded" } },
      [device("gone").token]: { status: "error", details: { error: "DeviceNotRegistered" } },
    };
    respond = (messages) =>
      Response.json({
        data: messages.map(({ to }) => verdicts[to] ?? { status: "ok", id: `ticket-${to}` }),
      });
    await assert.rejects(outbox(undefined, key), /Expo rejected one or more notifications/);
    assert.deepEqual(
      (await db.select().from(nativePushDeliveries)).map((r) => [r.effectId, r.deviceId]),
      [[key, "ok"]],
    );
    // Not done with its phones: the provider is not recorded yet.
    assert.deepEqual(await db.select().from(pushDeliveries), []);

    // The retry: the phone that got it is skipped, the gone one was removed,
    // and only the rate-limited one is sent it again.
    requests.length = 0;
    verdicts[device("limited").token] = { status: "ok", id: "ticket-limited" };
    await outbox(undefined, key);
    assert.deepEqual(recipients(), [device("limited").token]);
    assert.deepEqual(
      (await db.select({ provider: pushDeliveries.provider }).from(pushDeliveries)).map(
        (r) => r.provider,
      ),
      ["native"],
    );
    requests.length = 0;
    await outbox(undefined, key);
    assert.equal(requests.length, 0);
  });

  test("a failed batch owes the push to its phones only", async () => {
    const { db, nativePushTokens, nativePushDeliveries } = schema;
    await db
      .insert(nativePushTokens)
      .values(Array.from({ length: 101 }, (_, i) => device(String(i).padStart(3, "0"))));
    const key = await effect("effect-batches");
    let call = 0;
    respond = (messages) =>
      call++ === 0
        ? Response.json({ data: messages.map(() => ({ status: "ok" })) })
        : new Response("unavailable", { status: 503 });
    await assert.rejects(outbox(undefined, key), /Expo push request failed/);
    assert.equal((await db.select().from(nativePushDeliveries)).length, 100);
    requests.length = 0;
    respond = (messages) => Response.json({ data: messages.map(() => ({ status: "ok" })) });
    await outbox(undefined, key);
    assert.deepEqual(
      requests.map((r) => r.messages.length),
      [1],
    );
  });

  test("a push no phone can take is skipped, not retried", async () => {
    await schema.db.insert(schema.nativePushTokens).values([device("gone"), device("big")]);
    respond = (messages) =>
      Response.json({
        data: messages.map(({ to }) => ({
          status: "error",
          // Too big now, too big on every retry.
          details: { error: to === device("big").token ? "MessageTooBig" : "DeviceNotRegistered" },
        })),
      });
    assert.deepEqual(await outbox(undefined, await effect("effect-gone")), {
      skipped: "no device took the push",
    });
  });

  test("a receipt removes a phone only when it says the phone is gone", async () => {
    const { db, nativePushTokens, nativePushTickets } = schema;
    const age = (minutes: number) => sql`NOW(3) - INTERVAL ${minutes} MINUTE`;
    const registeredAt = age(26 * 60);
    await db.insert(nativePushTokens).values([
      { ...device("gone"), registeredAt },
      // Registered again after the push: the receipt is older than the phone's answer.
      { ...device("back"), registeredAt: age(5) },
      { ...device("limited"), registeredAt },
      { ...device("waiting"), registeredAt },
    ]);
    await db.insert(nativePushTickets).values([
      { id: "t-gone", deviceId: "gone", createdAt: age(20) },
      { id: "t-back", deviceId: "back", createdAt: age(20) },
      { id: "t-limited", deviceId: "limited", createdAt: age(20) },
      // Not ready yet at Expo, and still in its day.
      { id: "t-later", deviceId: "waiting", createdAt: age(20) },
      // Expo no longer has it.
      { id: "t-lost", deviceId: "waiting", createdAt: age(25 * 60) },
      // Too recent to ask.
      { id: "t-new", deviceId: "waiting", createdAt: age(1) },
    ]);
    const notRegistered = { status: "error", details: { error: "DeviceNotRegistered" } };
    respondReceipts = () =>
      Response.json({
        data: {
          "t-gone": notRegistered,
          "t-back": notRegistered,
          "t-limited": { status: "error", details: { error: "MessageRateExceeded" } },
        },
      });
    const { collectNativePushReceipts } = await import("@/lib/push/expo");
    assert.deepEqual(await collectNativePushReceipts(), {
      checked: 3,
      removed: 1,
      failed: 1,
      expired: 1,
    });
    // A ticket past Expo's day is dropped without asking.
    assert.deepEqual(
      receiptRequests.map((ids) => ids.sort()),
      [["t-back", "t-gone", "t-later", "t-limited"]],
    );
    assert.deepEqual(
      (await db.select({ id: nativePushTokens.id }).from(nativePushTokens)).map((r) => r.id).sort(),
      ["back", "limited", "waiting"],
    );
    assert.deepEqual(
      (await db.select({ id: nativePushTickets.id }).from(nativePushTickets))
        .map((r) => r.id)
        .sort(),
      ["t-later", "t-new"],
    );
  });

  test("tickets still waiting for their receipt never hold back newer ones", async () => {
    const { db, nativePushTokens, nativePushTickets } = schema;
    const age = (minutes: number) => sql`NOW(3) - INTERVAL ${minutes} MINUTE`;
    const registeredAt = age(26 * 60);
    await db.insert(nativePushTokens).values([
      { ...device("waiting"), registeredAt },
      { ...device("gone"), registeredAt },
    ]);
    // A large batch Expo has no receipts for yet, older than the newest push.
    await db.insert(nativePushTickets).values(
      Array.from({ length: 1000 }, (_, i) => ({
        id: `t-wait-${String(i).padStart(4, "0")}`,
        deviceId: "waiting",
        createdAt: age(60),
      })),
    );
    await db
      .insert(nativePushTickets)
      .values({ id: "t-gone", deviceId: "gone", createdAt: age(20) });
    respondReceipts = (ids) =>
      Response.json({
        data: ids.includes("t-gone")
          ? { "t-gone": { status: "error", details: { error: "DeviceNotRegistered" } } }
          : {},
      });
    const { collectNativePushReceipts } = await import("@/lib/push/expo");
    assert.deepEqual(await collectNativePushReceipts(), {
      checked: 1,
      removed: 1,
      failed: 0,
      expired: 0,
    });
    assert.deepEqual(
      receiptRequests.map((ids) => ids.length),
      [1000, 1],
    );
    assert.deepEqual(
      (await db.select({ id: nativePushTokens.id }).from(nativePushTokens)).map((r) => r.id),
      ["waiting"],
    );
    assert.equal((await db.select().from(nativePushTickets)).length, 1000);
  });

  test("losing the claim before a send prevents the provider call", async () => {
    await schema.db.insert(schema.nativePushTokens).values(device("phone"));
    await assert.rejects(
      outbox(async () => {
        throw new Error("claim lost");
      }),
    );
    assert.equal(requests.length, 0);
  });
});
