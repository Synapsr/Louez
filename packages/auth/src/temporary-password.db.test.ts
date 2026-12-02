import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import { z } from "zod";

// An account given a temporary password, on MySQL with Better Auth's drizzle
// adapter, the app's tables and the hooks of ./temporary-password.ts, wired
// as ./index.ts wires them. E-mail codes are read from the sender, Google's
// token endpoint is answered in the process, and a password check can be held
// mid-way to run another sign-in meanwhile.

const ORIGIN = "https://app.example.com";
const SECRET = "temporary-password-test-secret-never-used-in-production-123";
const TEMPORARY = "Temporary-pass-1234";
const CHOSEN = "My-own-password-5678";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

const sessionSchema = z
  .object({
    session: z.object({ token: z.string() }),
    user: z.object({ id: z.string(), email: z.string(), mustChangePassword: z.boolean() }),
  })
  .nullable();
const errorSchema = z.object({ code: z.string() });

/** The codes the e-mail sender would have sent, by address and purpose. */
const sentCodes = new Map<string, string>();
/** The address the next Google sign-in answers for. */
let googleEmail = "";
/** Awaited inside the next password check, once, when set. */
let holdPasswordCheck: (() => Promise<void>) | null = null;
/** Awaited just before the next password is written, once, when set. */
let holdPasswordWrite: (() => Promise<void>) | null = null;

/** A point a request stops at until `release()`: `reached` once it is there. */
const pausePoint = () => {
  let arrive: () => void = () => {};
  let release: () => void = () => {};
  const reached = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    reached,
    release: () => release(),
    stop: async () => {
      arrive();
      await released;
    },
  };
};

async function buildAuth(db: typeof import("@louez/db").db) {
  const { betterAuth } = await import("better-auth");
  const { drizzleAdapter } = await import("better-auth/adapters/drizzle");
  const { createAuthMiddleware } = await import("better-auth/api");
  const { emailOTP } = await import("better-auth/plugins");
  const { verifyPassword } = await import("better-auth/crypto");
  const { nanoid } = await import("nanoid");
  const { authTables } = await import("./tables");
  const hooks = await import("./temporary-password");
  return betterAuth({
    baseURL: ORIGIN,
    basePath: "/api/auth",
    secret: SECRET,
    trustedOrigins: [ORIGIN],
    database: drizzleAdapter(db, { provider: "mysql", schema: authTables }),
    advanced: { database: { generateId: () => nanoid() } },
    rateLimit: { enabled: false },
    logger: { disabled: true },
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    account: { accountLinking: { enabled: true } },
    user: { additionalFields: hooks.mustChangePasswordField },
    socialProviders: {
      google: {
        clientId: "google-client",
        clientSecret: "google-secret",
        getUserInfo: async () => ({
          user: { email: googleEmail, name: "Google user", emailVerified: true },
          data: {
            sub: `google-${googleEmail}`,
            email: googleEmail,
            email_verified: true,
            name: "Google user",
            given_name: "Google",
            family_name: "User",
            picture: "",
            aud: "google-client",
            azp: "google-client",
            iss: "https://accounts.google.com",
            iat: 0,
            exp: 0,
          },
        }),
      },
    },
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user }) => {
        await hooks.closePasswordReset(user.id);
      },
      password: {
        verify: async (input) => {
          const hold = holdPasswordCheck;
          holdPasswordCheck = null;
          await hold?.();
          return verifyPassword(input);
        },
      },
    },
    databaseHooks: {
      session: {
        create: {
          after: async (session, context) => {
            await hooks.confirmPasswordSignIn(session, context);
          },
        },
      },
      account: {
        update: {
          before: async (account) => {
            if (!("password" in account)) return;
            const hold = holdPasswordWrite;
            holdPasswordWrite = null;
            await hold?.();
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        await hooks.temporaryPasswordBefore(ctx);
        if (ctx.path !== "/change-password") return;
        return { context: { ...ctx, body: { ...ctx.body, revokeOtherSessions: true } } };
      }),
      after: createAuthMiddleware(async (ctx) => {
        await hooks.temporaryPasswordAfter(ctx);
      }),
    },
    plugins: [
      emailOTP({
        async sendVerificationOTP({ email, otp, type }) {
          sentCodes.set(`${type}:${email}`, otp);
        },
      }),
    ],
  });
}

describe(
  "an account on a temporary password (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orm: typeof import("drizzle-orm");
    let auth: Awaited<ReturnType<typeof buildAuth>>;
    let hooks: typeof import("./temporary-password");
    const realFetch = globalThis.fetch;

    before(async () => {
      database = await createTestDatabase("auth_temporary_password");
      louezDb = await import("@louez/db");
      orm = await import("drizzle-orm");
      auth = await buildAuth(louezDb.db);
      hooks = await import("./temporary-password");
      // Google's token endpoint, answered here; every other request goes out as usual.
      globalThis.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.startsWith(GOOGLE_TOKEN_ENDPOINT)) {
          return Response.json({
            access_token: "google-access",
            token_type: "Bearer",
            expires_in: 3600,
          });
        }
        return realFetch(input, init);
      };
    });

    after(async () => {
      globalThis.fetch = realFetch;
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /** A browser: its own cookie jar. */
    const browser = () => {
      const jar = new Map<string, string>();
      /** The headers this browser sends: its cookies. */
      const headers = () => {
        const sent = new Headers({ origin: ORIGIN });
        if (jar.size)
          sent.set("cookie", [...jar].map(([key, value]) => `${key}=${value}`).join("; "));
        return sent;
      };
      const request = async (path: string, body?: object, query = "") => {
        const sent = headers();
        if (body) sent.set("content-type", "application/json");
        const response = await auth.handler(
          new Request(`${ORIGIN}/api/auth${path}${query}`, {
            method: body ? "POST" : "GET",
            headers: sent,
            redirect: "manual",
            ...(body ? { body: JSON.stringify(body) } : {}),
          }),
        );
        for (const setCookie of response.headers.getSetCookie()) {
          const [nameValue] = setCookie.split(";");
          const separator = nameValue.indexOf("=");
          const name = nameValue.slice(0, separator);
          const value = nameValue.slice(separator + 1);
          if (value && !/max-age=0/i.test(setCookie)) jar.set(name, value);
          else jar.delete(name);
        }
        return response;
      };
      /** The session as this browser's cookie cache serves it, unless told to read the database. */
      const session = async (fromDatabase = false) =>
        sessionSchema.parse(
          await (
            await request("/get-session", undefined, fromDatabase ? "?disableCookieCache=true" : "")
          ).json(),
        );
      return { headers, request, session };
    };

    const errorCode = async (response: Response) => errorSchema.parse(await response.json()).code;

    const userRow = async (email: string) => {
      const [row] = await louezDb.db
        .select({ id: louezDb.users.id, mustChangePassword: louezDb.users.mustChangePassword })
        .from(louezDb.users)
        .where(orm.eq(louezDb.users.email, email));
      return row;
    };

    const hasPassword = async (userId: string) =>
      (
        await louezDb.db
          .select({ id: louezDb.accounts.id })
          .from(louezDb.accounts)
          .where(
            orm.and(
              orm.eq(louezDb.accounts.userId, userId),
              orm.eq(louezDb.accounts.providerId, "credential"),
            ),
          )
      ).length === 1;

    /**
     * An account as an administrator provisions it: an address they vouch for,
     * and a password the user is required to change.
     */
    const provision = async (email: string, { temporary = true } = {}) => {
      const response = await browser().request("/sign-up/email", {
        email,
        password: TEMPORARY,
        name: "Provisioned",
      });
      assert.equal(response.status, 200, await response.text());
      const { id } = await userRow(email);
      // The sign-up's own session is not the user's.
      await louezDb.db.delete(louezDb.sessions).where(orm.eq(louezDb.sessions.userId, id));
      await louezDb.db
        .update(louezDb.users)
        .set({ emailVerified: true, mustChangePassword: temporary })
        .where(orm.eq(louezDb.users.id, id));
      return id;
    };

    const signInWithPassword = async (email: string, password = TEMPORARY) => {
      const client = browser();
      const response = await client.request("/sign-in/email", { email, password });
      return { client, response };
    };

    const signInWithCode = async (email: string) => {
      const client = browser();
      const sent = await client.request("/email-otp/send-verification-otp", {
        email,
        type: "sign-in",
      });
      assert.equal(sent.status, 200, await sent.text());
      const otp = sentCodes.get(`sign-in:${email}`);
      assert.ok(otp, "a sign-in code was sent");
      const response = await client.request("/sign-in/email-otp", { email, otp });
      assert.equal(response.status, 200, await response.text());
      return client;
    };

    test("migration 0120: the column defaults to false, never null", async () => {
      const connection = await database.connect();
      try {
        const [rows] = await connection.query(
          `SELECT COLUMN_DEFAULT AS columnDefault, IS_NULLABLE AS nullable
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'must_change_password'`,
        );
        assert.deepEqual(rows, [{ columnDefault: "0", nullable: "NO" }]);
      } finally {
        await connection.end();
      }
      const id = await provision("default@tp.test", { temporary: false });
      assert.equal((await userRow("default@tp.test")).mustChangePassword, false);
      assert.equal(await hasPassword(id), true);
    });

    test("no client sets the requirement: not at sign-up, not through update-user", async () => {
      const client = browser();
      const signUp = await client.request("/sign-up/email", {
        email: "input@tp.test",
        password: TEMPORARY,
        name: "Input",
        mustChangePassword: true,
      });
      assert.ok(signUp.status === 200 || signUp.status === 400, await signUp.text());
      assert.notEqual((await userRow("input@tp.test"))?.mustChangePassword, true);

      const { client: owner } = await signInWithPassword("default@tp.test");
      await owner.request("/update-user", { mustChangePassword: true });
      assert.equal((await userRow("default@tp.test")).mustChangePassword, false);
    });

    test("the temporary password signs in, keeps the requirement and opens nothing but the change", async () => {
      const id = await provision("temporary@tp.test");
      const { client, response } = await signInWithPassword("temporary@tp.test");
      assert.equal(response.status, 200, await response.clone().text());
      // What the sign-in page reads to go to the change first.
      const signedIn = z
        .object({ user: z.object({ mustChangePassword: z.boolean() }) })
        .parse(await response.json());
      assert.equal(signedIn.user.mustChangePassword, true);
      assert.equal((await userRow("temporary@tp.test")).mustChangePassword, true);
      assert.equal(await hasPassword(id), true);

      // The session reads itself, with the requirement.
      assert.equal((await client.session())?.user.mustChangePassword, true);
      // Anything else that acts on the session is refused.
      for (const [path, body] of [
        ["/list-sessions", undefined],
        ["/update-user", { name: "Changed" }],
        ["/revoke-other-sessions", {}],
        ["/link-social", { provider: "google" }],
      ] as const) {
        const refused = await client.request(path, body);
        assert.equal(refused.status, 403, path);
        assert.equal(await errorCode(refused), "PASSWORD_CHANGE_REQUIRED", path);
      }
      // Signing out stays possible.
      assert.equal((await client.request("/sign-out", {})).status, 200);
      assert.equal(await client.session(), null);
    });

    test("the temporary password cannot be changed into itself", async () => {
      const { client } = await signInWithPassword("temporary@tp.test");
      const refused = await client.request("/change-password", {
        currentPassword: TEMPORARY,
        newPassword: TEMPORARY,
      });
      assert.equal(refused.status, 400);
      assert.equal(await errorCode(refused), "PASSWORD_MUST_BE_DIFFERENT");
      // Nor does a failed change clear anything.
      const wrong = await client.request("/change-password", {
        currentPassword: "Not-the-temporary-one",
        newPassword: CHOSEN,
      });
      assert.equal(await errorCode(wrong), "INVALID_PASSWORD");
      assert.equal((await userRow("temporary@tp.test")).mustChangePassword, true);
    });

    test("a new password clears the requirement, signs the other devices out and opens the account", async () => {
      const { client } = await signInWithPassword("temporary@tp.test");
      const { client: otherDevice } = await signInWithPassword("temporary@tp.test");

      const changed = await client.request("/change-password", {
        currentPassword: TEMPORARY,
        newPassword: CHOSEN,
      });
      assert.equal(changed.status, 200, await changed.text());
      assert.equal((await userRow("temporary@tp.test")).mustChangePassword, false);

      // The cookie cache the change set already says so: no stale requirement.
      assert.equal((await client.session())?.user.mustChangePassword, false);
      assert.equal((await client.session(true))?.user.mustChangePassword, false);
      assert.equal((await client.request("/list-sessions")).status, 200);
      // The other device is signed out.
      assert.equal(await otherDevice.session(true), null);
      // The temporary password is gone, the new one works.
      assert.equal((await signInWithPassword("temporary@tp.test")).response.status, 401);
      assert.equal((await signInWithPassword("temporary@tp.test", CHOSEN)).response.status, 200);
    });

    test("a reset by e-mail code clears the requirement", async () => {
      await provision("reset@tp.test");
      const client = browser();
      const requested = await client.request("/email-otp/request-password-reset", {
        email: "reset@tp.test",
      });
      assert.equal(requested.status, 200, await requested.text());
      const otp = sentCodes.get("forget-password:reset@tp.test");
      assert.ok(otp, "a reset code was sent");
      const reset = await client.request("/email-otp/reset-password", {
        email: "reset@tp.test",
        otp,
        password: CHOSEN,
      });
      assert.equal(reset.status, 200, await reset.text());
      assert.equal((await userRow("reset@tp.test")).mustChangePassword, false);
    });

    test("a sign-in by e-mail code retires the temporary password and opens the account", async () => {
      const id = await provision("code@tp.test");
      // Someone else who knows the temporary password, signed in with it.
      const { client: holder } = await signInWithPassword("code@tp.test");
      const client = await signInWithCode("code@tp.test");

      assert.equal((await userRow("code@tp.test")).mustChangePassword, false);
      assert.equal(await hasPassword(id), false);
      assert.equal((await client.session())?.user.mustChangePassword, false);
      assert.equal((await client.request("/list-sessions")).status, 200);
      // Nobody signs in with the temporary password any more, and its session is gone.
      assert.equal((await signInWithPassword("code@tp.test")).response.status, 401);
      assert.equal(await holder.session(true), null);
    });

    test("a Google sign-in retires the temporary password and opens the account", async () => {
      const id = await provision("google@tp.test");
      googleEmail = "google@tp.test";
      const client = browser();
      const started = await client.request("/sign-in/social", {
        provider: "google",
        callbackURL: `${ORIGIN}/dashboard`,
      });
      assert.equal(started.status, 200, await started.clone().text());
      const { url } = z.object({ url: z.string() }).parse(await started.json());
      const state = new URL(url).searchParams.get("state");
      assert.ok(state, "the authorization URL carries a state");

      const callback = await client.request(
        "/callback/google",
        undefined,
        `?code=the-code&state=${state}`,
      );
      assert.equal(callback.status, 302, await callback.clone().text());
      assert.equal(callback.headers.get("location"), `${ORIGIN}/dashboard`);

      assert.equal((await userRow("google@tp.test")).mustChangePassword, false);
      assert.equal(await hasPassword(id), false);
      assert.equal((await client.session())?.user.mustChangePassword, false);
      assert.equal((await signInWithPassword("google@tp.test")).response.status, 401);
    });

    /**
     * The session a browser's cookie cache serves, as `auth()` reads it: the
     * cache, then the session's row (`readSessionAccess`). Null when the cache
     * has none; `access` null when the row is gone.
     */
    const appSession = async (client: ReturnType<typeof browser>) => {
      const cached = await auth.api.getSession({ headers: client.headers() });
      return cached && { cached, access: await hooks.readSessionAccess(cached.session) };
    };

    /** What a browser's old cookie still gets, without reading the database itself. */
    const refusedEverywhere = async (client: ReturnType<typeof browser>) => {
      const read = await appSession(client);
      // The cookie cache alone still vouches for the session: the window under test.
      assert.ok(read, "the cookie cache still serves it");
      assert.equal(read.access, null);
      const route = await client.request("/list-sessions");
      assert.equal(route.status, 401, await route.clone().text());
    };

    test("a session the temporary password opened is refused at once once revoked, cookie cache or not", async () => {
      // Retired by a sign-in with an e-mail code.
      await provision("revoked-code@tp.test");
      const { client: byCode } = await signInWithPassword("revoked-code@tp.test");
      await signInWithCode("revoked-code@tp.test");
      await refusedEverywhere(byCode);

      // Changed from another device.
      await provision("revoked-change@tp.test");
      const { client: byChange } = await signInWithPassword("revoked-change@tp.test");
      const { client: changer } = await signInWithPassword("revoked-change@tp.test");
      const changed = await changer.request("/change-password", {
        currentPassword: TEMPORARY,
        newPassword: CHOSEN,
      });
      assert.equal(changed.status, 200, await changed.text());
      await refusedEverywhere(byChange);

      // Reset by e-mail code.
      await provision("revoked-reset@tp.test");
      const { client: byReset } = await signInWithPassword("revoked-reset@tp.test");
      const requested = await browser().request("/email-otp/request-password-reset", {
        email: "revoked-reset@tp.test",
      });
      assert.equal(requested.status, 200, await requested.text());
      const reset = await browser().request("/email-otp/reset-password", {
        email: "revoked-reset@tp.test",
        otp: sentCodes.get("forget-password:revoked-reset@tp.test"),
        password: CHOSEN,
      });
      assert.equal(reset.status, 200, await reset.text());
      await refusedEverywhere(byReset);

      // The session that changed the password goes on, from its cookie cache too.
      assert.equal((await appSession(changer))?.access?.passwordChangeRequired, false);
    });

    test("a session whose cookie never said so is refused at once once a retirement revoked it", async () => {
      // An ordinary session: its cookie cache says no password change is due.
      await provision("ordinary@tp.test", { temporary: false });
      const { client: ordinary } = await signInWithPassword("ordinary@tp.test");
      assert.equal((await ordinary.session())?.user.mustChangePassword, false);
      // Then the account is given a temporary password, and a sign-in by
      // e-mail code retires it, revoking every other session.
      const [{ id }] = await louezDb.db
        .select({ id: louezDb.users.id })
        .from(louezDb.users)
        .where(orm.eq(louezDb.users.email, "ordinary@tp.test"));
      await louezDb.db
        .update(louezDb.users)
        .set({ mustChangePassword: true })
        .where(orm.eq(louezDb.users.id, id));
      await signInWithCode("ordinary@tp.test");
      assert.equal((await userRow("ordinary@tp.test")).mustChangePassword, false);

      // The old cookie: requirement false in the cache and in the database, row gone.
      assert.equal((await ordinary.session())?.user.mustChangePassword, false);
      await refusedEverywhere(ordinary);
    });

    test("a password check that outlives the password's retirement opens no session", async () => {
      const id = await provision("race@tp.test");
      // The password sign-in reads the temporary password, then is held mid-check.
      const check = pausePoint();
      holdPasswordCheck = check.stop;
      const racing = signInWithPassword("race@tp.test");
      await check.reached;

      // Meanwhile a sign-in by e-mail code retires the temporary password.
      const byCode = await signInWithCode("race@tp.test");
      assert.equal(await hasPassword(id), false);

      check.release();
      const { client: late, response } = await racing;
      assert.equal(response.status, 401, await response.clone().text());
      assert.equal(await errorCode(response), "INVALID_EMAIL_OR_PASSWORD");
      assert.equal(await late.session(), null);
      // The code's session is the only one.
      const open = await louezDb.db
        .select({ id: louezDb.sessions.id })
        .from(louezDb.sessions)
        .where(orm.eq(louezDb.sessions.userId, id));
      assert.equal(open.length, 1);
      assert.equal((await byCode.session(true))?.user.mustChangePassword, false);
    });

    test("a password check that outlives a reset opens no session", async () => {
      const id = await provision("reset-race@tp.test");
      const check = pausePoint();
      holdPasswordCheck = check.stop;
      // The temporary password is read and checked, then the check is held.
      const racing = signInWithPassword("reset-race@tp.test");
      await check.reached;

      // Meanwhile the owner resets the password by e-mail code: same account
      // row, new password, requirement cleared.
      const requested = await browser().request("/email-otp/request-password-reset", {
        email: "reset-race@tp.test",
      });
      assert.equal(requested.status, 200, await requested.text());
      const reset = await browser().request("/email-otp/reset-password", {
        email: "reset-race@tp.test",
        otp: sentCodes.get("forget-password:reset-race@tp.test"),
        password: CHOSEN,
      });
      assert.equal(reset.status, 200, await reset.text());
      assert.equal(await hasPassword(id), true);
      assert.equal((await userRow("reset-race@tp.test")).mustChangePassword, false);

      check.release();
      const { client: late, response } = await racing;
      assert.equal(response.status, 401, await response.clone().text());
      assert.equal(await errorCode(response), "INVALID_EMAIL_OR_PASSWORD");
      assert.equal(await late.session(), null);
      const open = await louezDb.db
        .select({ id: louezDb.sessions.id })
        .from(louezDb.sessions)
        .where(orm.eq(louezDb.sessions.userId, id));
      assert.equal(open.length, 0);
      // The new password works.
      assert.equal((await signInWithPassword("reset-race@tp.test", CHOSEN)).response.status, 200);
    });

    test("a password check that straddles a reset's revocation keeps no session", async () => {
      const email = "reset-straddle@tp.test";
      const id = await provision(email);

      // 1. The password sign-in reads the temporary password, then is held mid-check.
      const check = pausePoint();
      holdPasswordCheck = check.stop;
      const racing = signInWithPassword(email);
      await check.reached;

      // 2. A reset by e-mail code revokes the sessions, then is held before it
      // writes the new password.
      const requested = await browser().request("/email-otp/request-password-reset", { email });
      assert.equal(requested.status, 200, await requested.text());
      const write = pausePoint();
      holdPasswordWrite = write.stop;
      const resetting = browser().request("/email-otp/reset-password", {
        email,
        otp: sentCodes.get(`forget-password:${email}`),
        password: CHOSEN,
      });
      await write.reached;

      // 3. The sign-in goes on: the temporary password is still the one
      // written, so its session is opened and confirmed.
      check.release();
      const { client: late, response } = await racing;
      assert.equal(response.status, 200, await response.clone().text());

      // 4. The reset writes the new password and closes.
      write.release();
      const reset = await resetting;
      assert.equal(reset.status, 200, await reset.clone().text());
      assert.equal((await userRow(email)).mustChangePassword, false);

      // The old cookie, its cache still vouching for it, opens nothing, and no session survives.
      await refusedEverywhere(late);
      const open = await louezDb.db
        .select({ id: louezDb.sessions.id })
        .from(louezDb.sessions)
        .where(orm.eq(louezDb.sessions.userId, id));
      assert.equal(open.length, 0);
      assert.equal(await late.session(true), null);
      // The temporary password is gone, the new one works.
      assert.equal((await signInWithPassword(email)).response.status, 401);
      assert.equal((await signInWithPassword(email, CHOSEN)).response.status, 200);
    });

    test("an account without the requirement is left as it was", async () => {
      const id = await provision("standard@tp.test", { temporary: false });
      // A passwordless sign-in keeps the password the user chose.
      await signInWithCode("standard@tp.test");
      assert.equal(await hasPassword(id), true);

      const { client, response } = await signInWithPassword("standard@tp.test");
      assert.equal(response.status, 200);
      assert.equal((await client.request("/list-sessions")).status, 200);
      // Better Auth's own rules apply to the change, and nothing more.
      const same = await client.request("/change-password", {
        currentPassword: TEMPORARY,
        newPassword: TEMPORARY,
      });
      assert.equal(same.status, 200, await same.text());
      assert.equal((await userRow("standard@tp.test")).mustChangePassword, false);
    });
  },
);
