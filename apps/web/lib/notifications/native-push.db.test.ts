import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";
import webpush from "web-push";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import { DEFAULT_NOTIFICATION_SETTINGS } from "@louez/types";

import type { PushPayload } from "@/lib/push/client";
import { buildAdminPushPayload } from "@/lib/push/notifications";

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

function device(id: string, userId = "alice", storeId = "store-a") {
  return {
    id,
    userId,
    storeId,
    installationId: `installation-${id}`,
    token: `ExpoPushToken[device-${id}]`,
    appVersion: "1.0",
    platform: "ios" as const,
  };
}

type Message = { to: string; title: string; body: string; data: unknown };
const requests: { url: string; options: RequestInit; messages: Message[] }[] = [];
let respond: (messages: Message[]) => Response;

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
    const { db, users, stores, storeMembers, pushSubscriptions } = schema;
    await db.insert(users).values([
      { id: "alice", email: "alice@example.test" },
      { id: "bob", email: "bob@example.test" },
      { id: "carol", email: "carol@example.test" },
    ]);
    await db.insert(stores).values([
      { id: "store-a", name: "Vélos", slug: "velos", userId: "alice" },
      { id: "store-b", name: "Skis", slug: "skis", userId: "alice" },
    ]);
    await db.insert(storeMembers).values([
      { userId: "alice", storeId: "store-a", role: "owner" },
      { userId: "bob", storeId: "store-a", role: "member" },
      { userId: "alice", storeId: "store-b", role: "owner" },
      { userId: "carol", storeId: "store-b", role: "member" },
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
    browsers.length = requests.length = 0;
    respond = (messages) =>
      Response.json({ data: messages.map(() => ({ status: "ok", id: "ticket" })) });
    await schema.db.delete(schema.nativePushTokens);
  });

  const dispatch = () => dispatcher.dispatchNotification("reservation_new", context, deps);
  const outbox = (beforeSend = async () => {}) =>
    dispatcher.sendStoreNotificationChannel("reservation_new", context, "push", beforeSend);

  test("with no VAPID keys, every member's phone gets the store's localized event once", async () => {
    await schema.db.insert(schema.nativePushTokens).values([
      device("owner"),
      // The same phone registered from both of its user's stores gets one message.
      { ...device("owner", "alice", "store-b"), id: "owner-b" },
      { ...device("member", "bob"), platform: "android" },
      // Registered from another store of a member: still a phone of this store's team.
      device("other", "alice", "store-b"),
      // Not a member of this store.
      device("outsider", "carol", "store-b"),
    ]);
    assert.equal((await dispatch()).push.sent, true);
    assert.equal(requests.length, 1);
    const { url, options, messages } = requests[0];
    assert.equal(url, "https://exp.host/--/api/v2/push/send");
    assert.equal(options.method, "POST");
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer test-expo-access");
    assert.ok(options.signal instanceof AbortSignal);
    const { title, body } = buildAdminPushPayload("reservation_new", context, "fr")!;
    const shared = {
      title,
      body,
      sound: "default",
      data: {
        event: "reservation_new",
        storeId: "store-a",
        url: "/dashboard/reservations/res-1?store=store-a",
      },
    };
    assert.deepEqual(
      messages.sort((a, b) => a.to.localeCompare(b.to)),
      [
        { ...shared, to: device("member").token, channelId: "reservations" },
        { ...shared, to: device("other").token, threadId: "store-a" },
        { ...shared, to: device("owner").token, threadId: "store-a" },
      ],
    );
    assert.deepEqual(browsers, []);
  });

  test("an opted-in payment uses the same link for web and native without an Expo access token", async () => {
    await schema.db.insert(schema.nativePushTokens).values(device("phone"));
    Reflect.set(env, "VAPID_PRIVATE_KEY", "private");
    Reflect.set(env, "EXPO_ACCESS_TOKEN", undefined);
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

  test("each outbox batch checks its claim and applies tickets in request order", async () => {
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
          return { status: "ok", id: "ticket" };
        }),
      });
    let claims = 0;
    await outbox(async () => {
      claims++;
    });
    assert.equal(claims, 2);
    assert.deepEqual(
      requests.map((r) => r.messages.length),
      [100, 1],
    );
    const rows = await db.select().from(nativePushTokens);
    assert.equal(rows.length, 99);
    assert.ok(rows.every((r) => r.id !== "0" && r.id !== "1"));
    assert.equal(rows.find((r) => r.id === "2")?.failureCount, 2);
    assert.equal(rows.filter((r) => r.lastSuccessAt && r.failureCount === 0).length, 98);
  });

  test("a failed batch can retry without expiring phones or duplicating a successful web push", async () => {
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
    await outbox();
    assert.deepEqual(browsers, [buildAdminPushPayload("reservation_new", context, "fr")]);
    const [row] = await db.select().from(nativePushTokens).where(eq(nativePushTokens.id, "phone"));
    assert.equal(row.failureCount, 2);
    assert.equal(row.lastSuccessAt, null);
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
