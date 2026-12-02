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
// PASSWORD_CHANGE_REQUIRED. A revoked session is refused at once, though its
// cookie cache still vouches for it, whatever that cache says. Better Auth
// stays out: a session is read from test headers. Read from its row, it is
// gone when revoked and carries the database's requirement; read from the
// cookie cache, it stands, with what the cache says. `auth()` answers as it
// does for such sessions, with nothing.

const SESSION_HEADER = "x-test-session-user";
/** What the cookie cache says of the requirement: "1" for due, absent for not. */
const CACHED_REQUIREMENT_HEADER = "x-test-cached-requirement";
/** The session's row is gone: only the cookie cache still has it. */
const REVOKED_HEADER = "x-test-revoked";

mock.module("@louez/auth", {
  namedExports: {
    auth: async () => null,
    authInstance: {
      api: {
        getSession: async ({
          headers,
          query,
        }: {
          headers: Headers;
          query?: { disableCookieCache?: boolean };
        }) => {
          const id = headers.get(SESSION_HEADER);
          if (!id) return null;
          const email = `${id}@pc.test`;
          if (!query?.disableCookieCache) {
            return {
              user: { id, email, mustChangePassword: headers.has(CACHED_REQUIREMENT_HEADER) },
            };
          }
          if (headers.has(REVOKED_HEADER)) return null;
          const { db, users } = await import("@louez/db");
          const { eq } = await import("drizzle-orm");
          const [row] = await db
            .select({ mustChangePassword: users.mustChangePassword })
            .from(users)
            .where(eq(users.id, id));
          return row ? { user: { id, email, mustChangePassword: row.mustChangePassword } } : null;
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

    test("a revoked session is refused at once, though its cookie cache still vouches for it", async () => {
      const revoked = (extra: Record<string, string>) => {
        const context = session(TEMPORARY, TEMPORARY_STORE);
        for (const [name, value] of Object.entries(extra)) context.headers.set(name, value);
        return context;
      };
      // Changed, reset or retired by a passwordless sign-in: requirement cleared, session row gone.
      await setRequirement(TEMPORARY, false);
      try {
        await refused(
          readNotes(revoked({ [CACHED_REQUIREMENT_HEADER]: "1", [REVOKED_HEADER]: "1" })),
          401,
          "UNAUTHENTICATED",
        );
        await assert.rejects(
          orpc.call(
            procedures.dashboardProcedure.handler(() => "pong"),
            undefined,
            {
              context: {
                headers: revoked({ [CACHED_REQUIREMENT_HEADER]: "1", [REVOKED_HEADER]: "1" })
                  .headers,
                getCurrentStore: async () => null,
              },
            },
          ),
          (error: unknown) => error instanceof orpc.ORPCError && error.status === 401,
        );
        // The same session, still standing, goes on.
        assert.equal(
          (await readNotes(revoked({ [CACHED_REQUIREMENT_HEADER]: "1" }))).storeId,
          TEMPORARY_STORE,
        );
      } finally {
        await setRequirement(TEMPORARY, true);
      }
      // Still required, revoked or not: refused.
      await refused(readNotes(revoked({ [REVOKED_HEADER]: "1" })), 401, "UNAUTHENTICATED");

      // An ordinary session, its cookie cache saying nothing is due, revoked when
      // a temporary password given since was retired: requirement false in the
      // cache and in the database, row gone.
      await refused(
        readNotes({
          ...session(OWNER, STORE),
          headers: new Headers({
            [SESSION_HEADER]: OWNER,
            [REVOKED_HEADER]: "1",
            cookie: `louez_active_store=${STORE}`,
          }),
        }),
        401,
        "UNAUTHENTICATED",
      );
    });

    test("an API key is no session: the requirement is about the password alone", async () => {
      const created = await apiKeys.createApiKey({
        db: louezDb.db,
        storeId: TEMPORARY_STORE,
        userId: TEMPORARY,
        name: "Test connection",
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
