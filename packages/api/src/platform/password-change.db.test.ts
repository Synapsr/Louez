import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { createMemoryStorage } from "./memory-storage";
import { createTestNewStores } from "./test-new-stores";
import { createTestUrls } from "./test-urls";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils", "@louez/utils/sanitize-rich-text"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A session whose user must still replace a temporary password reaches no
// procedure: the platform's and the legacy dashboard's alike answer 403
// PASSWORD_CHANGE_REQUIRED, read from the database on every call. Better Auth
// stays out: a session is read from a test header, and `auth()` answers as it
// does for such a session, with nothing.

const SESSION_HEADER = "x-test-session-user";

mock.module("@louez/auth", {
  namedExports: {
    auth: async () => null,
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@pc.test` } } : null;
        },
      },
    },
  },
});

const OWNER = "pc_owner_user_000001";
const TEMPORARY = "pc_temp_user_0000001";
const STORE = "pc_store_a_000000001";
const TEMPORARY_STORE = "pc_store_b_000000001";

describe(
  "a session on a temporary password (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orpc: typeof import("@orpc/server");
    let orm: typeof import("drizzle-orm");
    let procedures: typeof import("../procedures");
    let apiKeys: typeof import("../services/api-keys");
    let fixture: ReturnType<typeof import("./testing").createFixtureRouter>;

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
      database = await createTestDatabase("api_password_change");
      louezDb = await import("@louez/db");
      orpc = await import("@orpc/server");
      orm = await import("drizzle-orm");
      procedures = await import("../procedures");
      apiKeys = await import("../services/api-keys");
      fixture = (await import("./testing")).createFixtureRouter();

      await louezDb.db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@pc.test" },
        { id: TEMPORARY, email: "temporary@pc.test", mustChangePassword: true },
      ]);
      await louezDb.db.insert(louezDb.stores).values([
        { id: STORE, userId: OWNER, name: "A store", slug: "pc-store-a" },
        { id: TEMPORARY_STORE, userId: TEMPORARY, name: "B store", slug: "pc-store-b" },
      ]);
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: TEMPORARY_STORE, userId: TEMPORARY, role: "owner" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    const session = (userId: string, store: string) => ({
      headers: new Headers({ [SESSION_HEADER]: userId, cookie: `louez_active_store=${store}` }),
      transport: "rpc" as const,
      ports,
      receipt: {} as { operationId?: string },
    });

    const readNotes = (context: object) =>
      orpc.call(fixture.fixture.notes.list as never, {} as never, {
        context: context as never,
        path: ["fixture", "notes", "list"],
      }) as Promise<{ storeId: string }>;

    const setRequirement = (userId: string, required: boolean) =>
      louezDb.db
        .update(louezDb.users)
        .set({ mustChangePassword: required })
        .where(orm.eq(louezDb.users.id, userId));

    async function refused(promise: Promise<unknown>, status: number, code: string) {
      await assert.rejects(promise, (error: unknown) => {
        assert.ok(error instanceof orpc.ORPCError, String(error));
        assert.equal(error.status, status);
        assert.equal((error.data as { code?: string } | undefined)?.code, code);
        return true;
      });
    }

    test("an account's requirement defaults to false", async () => {
      const [owner] = await louezDb.db
        .select({ mustChangePassword: louezDb.users.mustChangePassword })
        .from(louezDb.users)
        .where(orm.eq(louezDb.users.id, OWNER));
      assert.equal(owner.mustChangePassword, false);
    });

    test("the platform's procedures refuse the session with 403 until the password is changed", async () => {
      await refused(
        readNotes(session(TEMPORARY, TEMPORARY_STORE)),
        403,
        "PASSWORD_CHANGE_REQUIRED",
      );

      // Read on every call: cleared, the very next call goes through.
      await setRequirement(TEMPORARY, false);
      try {
        assert.equal(
          (await readNotes(session(TEMPORARY, TEMPORARY_STORE))).storeId,
          TEMPORARY_STORE,
        );
      } finally {
        await setRequirement(TEMPORARY, true);
      }
    });

    test("an account without the requirement works as before", async () => {
      assert.equal((await readNotes(session(OWNER, STORE))).storeId, STORE);
    });

    test("the legacy dashboard procedures refuse it the same way, and a missing session as before", async () => {
      const ping = procedures.dashboardProcedure.handler(() => "pong");
      const legacyContext = (headers: Headers) => ({
        headers,
        getCurrentStore: async () => null,
      });

      await refused(
        orpc.call(ping, undefined, {
          context: legacyContext(new Headers({ [SESSION_HEADER]: TEMPORARY })),
        }),
        403,
        "PASSWORD_CHANGE_REQUIRED",
      );
      await assert.rejects(
        orpc.call(ping, undefined, { context: legacyContext(new Headers()) }),
        (error: unknown) => error instanceof orpc.ORPCError && error.status === 401,
      );
    });

    test("an API key is no session: the requirement is about the password alone", async () => {
      const created = await apiKeys.createApiKey({
        db: louezDb.db,
        storeId: TEMPORARY_STORE,
        userId: TEMPORARY,
        name: "Test agent",
        permissions: {
          reservations: "none",
          products: "none",
          customers: "none",
          categories: "read",
          payments: "none",
          analytics: "none",
          settings: "none",
        },
      });
      const result = await readNotes({
        headers: new Headers({ authorization: `Bearer ${created.key}` }),
        transport: "openapi",
        ports,
        receipt: {},
      });
      assert.equal(result.storeId, TEMPORARY_STORE);
    });
  },
);
