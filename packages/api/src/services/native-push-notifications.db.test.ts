import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { and, eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { RegisterNativePushInput } from "@louez/validations";

const require = createRequire(import.meta.url);
mock.module("@louez/types", { namedExports: require("@louez/types") });

const phone: RegisterNativePushInput = {
  token: "ExpoPushToken[abc12345]",
  installationId: "phone-001",
  platform: "ios",
  deviceName: "Phone",
  appVersion: "1",
  locale: "fr",
};

const DAY = 24 * 60 * 60 * 1000;

describe("native push registrations", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let schema: typeof import("@louez/db");
  let service: typeof import("./native-push-notifications");

  before(async () => {
    database = await createTestDatabase("native_push");
    schema = await import("@louez/db");
    service = await import("./native-push-notifications");
  });

  after(async () => {
    await schema?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    const { db, users, sessions, stores, storeMembers } = schema;
    await db.delete(storeMembers);
    await db.delete(stores);
    await db.delete(sessions);
    await db.delete(users);
    await db.insert(users).values([
      { id: "alice", email: "alice@example.test" },
      { id: "bob", email: "bob@example.test" },
    ]);
    const expiresAt = new Date(Date.now() + DAY);
    await db.insert(sessions).values([
      { id: "alice-1", token: "token-alice-1", userId: "alice", expiresAt },
      { id: "alice-2", token: "token-alice-2", userId: "alice", expiresAt },
      { id: "bob-1", token: "token-bob-1", userId: "bob", expiresAt },
    ]);
    await db.insert(stores).values([
      { id: "a", userId: "alice", name: "A", slug: "store-a" },
      { id: "b", userId: "alice", name: "B", slug: "store-b" },
    ]);
    await db.insert(storeMembers).values([
      { userId: "alice", storeId: "a" },
      { userId: "alice", storeId: "b" },
      { userId: "bob", storeId: "b" },
    ]);
  });

  const register = (input = phone, userId = "alice", sessionId = `${userId}-1`) =>
    service.registerNativePushToken({ db: schema.db, userId, sessionId, input });
  const rows = () =>
    schema.db
      .select()
      .from(schema.nativePushTokens)
      .orderBy(schema.nativePushTokens.userId, schema.nativePushTokens.installationId);

  test("a phone is one row: a refresh updates it, a new token replaces it under a fresh id", async () => {
    assert.deepEqual(await register(), { success: true });
    const [initial] = await rows();
    await schema.db.update(schema.nativePushTokens).set({ failureCount: 2 });
    await register(
      { ...phone, deviceName: null, appVersion: "2", locale: "de" },
      "alice",
      "alice-2",
    );
    const registrations = await rows();
    assert.equal(registrations.length, 1);
    const [updated] = registrations;
    assert.equal(updated.id, initial.id);
    assert.equal(updated.failureCount, 0);
    assert.equal(updated.deviceName, null);
    assert.equal(updated.appVersion, "2");
    assert.equal(updated.locale, "de");
    assert.equal(updated.sessionId, "alice-2", "the row follows the session that registered it");
    const token = "ExpoPushToken[ABC12345]";
    await register({ ...phone, token });
    const rotated = await rows();
    assert.deepEqual(
      rotated.map((r) => r.token),
      [token],
    );
    assert.notEqual(rotated[0].id, initial.id);
  });

  test("unregistering is idempotent and only revokes the user's own installation", async () => {
    await register();
    await register({ ...phone, installationId: "phone-002", token: "ExpoPushToken[abcdefgh]" });
    await register({ ...phone, token: "ExpoPushToken[ijklmnop]" }, "bob");
    for (let i = 0; i < 2; i++) {
      assert.deepEqual(
        await service.unregisterNativePushToken({
          db: schema.db,
          userId: "alice",
          installationId: phone.installationId,
        }),
        { success: true },
      );
    }
    assert.deepEqual(
      (await rows()).map((r) => [r.userId, r.installationId]),
      [
        ["alice", "phone-002"],
        ["bob", phone.installationId],
      ],
    );
  });

  test("on a shared phone, the token moves to the account that registers it", async () => {
    await register();
    await register(phone, "bob");
    assert.deepEqual(
      (await rows()).map((r) => [r.userId, r.sessionId]),
      [["bob", "bob-1"]],
    );
  });

  test("the oldest phones fall off at 10, including concurrent registrations", async () => {
    await register();
    await schema.db
      .update(schema.nativePushTokens)
      .set({ registeredAt: new Date("2024-01-01"), createdAt: new Date("2024-01-01") });
    await Promise.all(
      Array.from({ length: service.MAX_NATIVE_PUSH_PHONES }, (_, i) =>
        register({
          ...phone,
          installationId: `another-${i}`,
          token: `ExpoPushToken[another-${i}]`,
        }),
      ),
    );
    const registrations = await rows();
    assert.equal(registrations.length, service.MAX_NATIVE_PUSH_PHONES);
    assert.ok(registrations.every((r) => r.token !== phone.token));
  });

  test("the phone ends with its session, not with a membership or a store", async () => {
    const { db, users, sessions, stores, storeMembers } = schema;
    await register();
    await register({ ...phone, installationId: "phone-002", token: "ExpoPushToken[other]" }, "bob");
    // Leaving one store keeps the phone: the others still notify it.
    await db
      .delete(storeMembers)
      .where(and(eq(storeMembers.userId, "alice"), eq(storeMembers.storeId, "a")));
    await db.delete(stores).where(eq(stores.id, "a"));
    assert.equal((await rows()).length, 2);
    // A sign-out deletes the session: its phone goes with it, whatever the phone answered.
    await db.delete(sessions).where(eq(sessions.token, "token-alice-1"));
    assert.deepEqual(
      (await rows()).map((r) => r.userId),
      ["bob"],
    );
    // A session that ended cannot register.
    await assert.rejects(register());
    await db.delete(users).where(eq(users.id, "bob"));
    assert.deepEqual(await rows(), []);
  });
});
