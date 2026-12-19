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
    const { db, users, stores, storeMembers } = schema;
    await db.delete(storeMembers);
    await db.delete(stores);
    await db.delete(users);
    await db.insert(users).values([
      { id: "alice", email: "alice@example.test" },
      { id: "bob", email: "bob@example.test" },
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

  const register = (storeId: string, input = phone, userId = "alice") =>
    service.registerNativePushToken({ db: schema.db, userId, storeId, input });
  const rows = () =>
    schema.db.select().from(schema.nativePushTokens).orderBy(schema.nativePushTokens.storeId);

  test("refresh updates metadata and clears failures, rotation preserves each registered store", async () => {
    assert.deepEqual(await register("a"), { success: true });
    const [initial] = await rows();
    await schema.db.update(schema.nativePushTokens).set({ failureCount: 2 });
    await register("a", { ...phone, deviceName: null, appVersion: "2", locale: "de" });
    const registrations = await rows();
    assert.equal(registrations.length, 1);
    const [updated] = registrations;
    assert.equal(updated.id, initial.id);
    assert.equal(updated.failureCount, 0);
    assert.equal(updated.deviceName, null);
    assert.equal(updated.appVersion, "2");
    assert.equal(updated.locale, "de");
    await register("b");
    const token = "ExpoPushToken[ABC12345]";
    await register("a", { ...phone, token });
    const refreshed = await rows();
    assert.deepEqual(
      refreshed.map((r) => [r.storeId, r.token]),
      [
        ["a", token],
        ["b", token],
      ],
    );
    assert.notEqual(refreshed[0].id, initial.id);
  });

  test("sign-out is idempotent and only revokes the user's own installation across stores", async () => {
    await register("a");
    await register("b");
    await register("a", {
      ...phone,
      installationId: "phone-002",
      token: "ExpoPushToken[abcdefgh]",
    });
    await register("b", { ...phone, token: "ExpoPushToken[ijklmnop]" }, "bob");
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

  test("on account change a phone loses the previous user's subscriptions", async () => {
    await register("a");
    await register("b");
    await register("b", phone, "bob");
    assert.deepEqual(
      (await rows()).map((r) => [r.storeId, r.userId]),
      [["b", "bob"]],
    );
  });

  test("the oldest rows fall off at 20, including concurrent registrations", async () => {
    await register("a");
    await schema.db.update(schema.nativePushTokens).set({ createdAt: new Date("2024-01-01") });
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        register("a", {
          ...phone,
          installationId: `another-${i}`,
          token: `ExpoPushToken[another-${i}]`,
        }),
      ),
    );
    const registrations = await rows();
    assert.equal(registrations.length, 20);
    assert.ok(registrations.every((r) => r.token !== phone.token));
  });

  test("membership, store and account deletions cascade and a former member cannot register again", async () => {
    const { db, users, stores, storeMembers } = schema;
    await register("a");
    await register("b");
    await register("b", { ...phone, token: "ExpoPushToken[abcdefgh]" }, "bob");
    await db
      .delete(storeMembers)
      .where(and(eq(storeMembers.userId, "alice"), eq(storeMembers.storeId, "a")));
    assert.equal((await rows()).length, 2);
    await assert.rejects(register("a"));
    await db.delete(users).where(eq(users.id, "bob"));
    assert.deepEqual(
      (await rows()).map((r) => [r.storeId, r.userId]),
      [["b", "alice"]],
    );
    await db.delete(stores).where(eq(stores.id, "b"));
    assert.deepEqual(await rows(), []);
  });
});
