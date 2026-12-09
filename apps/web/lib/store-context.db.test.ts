import assert from "node:assert/strict";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// Which stores a signed-in user opens (`verifyStoreAccess`), on a migrated database:
// platform staff every store but a demo one, by their own role where they are a member;
// anyone else the stores they are a member of. The session is stubbed.

const STAFF = "user_store_ctx_staff1";
const MEMBER = "user_store_ctx_member";
const STORE = "store_ctx_store_00001"; // 21 characters, as store ids are
const DEMO = "store_ctx_demo_000001";
const UNKNOWN = "store_ctx_unknown_001";

let session: { user: { id: string; email: string } } | null = null;
mock.module("@/lib/auth", { namedExports: { auth: async () => session } });
mock.module("next/headers", {
  namedExports: { cookies: async () => ({ get: () => undefined }) },
});

process.env.PLATFORM_ADMIN_EMAILS = "staff@store-context.test";

describe(
  "the stores a signed-in user opens (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let storeContext: typeof import("./store-context");

    before(async () => {
      database = await createTestDatabase("store_context_access");
      louezDb = await import("@louez/db");
      storeContext = await import("./store-context");
      await louezDb.db.insert(louezDb.users).values([
        { id: STAFF, email: "staff@store-context.test" },
        { id: MEMBER, email: "member@store-context.test" },
      ]);
      await louezDb.db.insert(louezDb.stores).values([
        { id: STORE, userId: MEMBER, name: "A store", slug: "store-ctx-a" },
        { id: DEMO, userId: MEMBER, name: "A demo", slug: "store-ctx-demo", demoVertical: "bikes" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      await louezDb.db.delete(louezDb.storeMembers);
      session = null;
    });

    const as = (id: string, email: string) => {
      session = { user: { id, email } };
    };
    const member = (userId: string, storeId: string, role: "owner" | "member") =>
      louezDb.db.insert(louezDb.storeMembers).values({ storeId, userId, role });

    test("platform staff: a store that is not a demo one, by their own role there, else platform_admin", async () => {
      as(STAFF, "Staff@Store-Context.test");
      assert.equal(await storeContext.verifyStoreAccess(STORE), "platform_admin");
      await member(STAFF, STORE, "member");
      assert.equal(await storeContext.verifyStoreAccess(STORE), "member");
    });

    test("platform staff: never a demo store, not even one they are a member of, nor a store that does not exist", async () => {
      as(STAFF, "staff@store-context.test");
      assert.equal(await storeContext.verifyStoreAccess(DEMO), null);
      await member(STAFF, DEMO, "owner");
      assert.equal(await storeContext.verifyStoreAccess(DEMO), null);
      assert.equal(await storeContext.verifyStoreAccess(UNKNOWN), null);
    });

    test("anyone else: the stores they are a member of, demo ones included, with their role", async () => {
      as(MEMBER, "member@store-context.test");
      assert.equal(await storeContext.verifyStoreAccess(STORE), null);
      await member(MEMBER, STORE, "owner");
      await member(MEMBER, DEMO, "owner");
      assert.equal(await storeContext.verifyStoreAccess(STORE), "owner");
      assert.equal(await storeContext.verifyStoreAccess(DEMO), "owner");
      session = null;
      assert.equal(await storeContext.verifyStoreAccess(STORE), null, "nobody signed in");
    });
  },
);
