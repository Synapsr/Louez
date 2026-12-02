import type { GenericEndpointContext } from "@better-auth/core";
import { APIError, type createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { accounts, db, sessions, users } from "@louez/db";

/**
 * Accounts given a temporary password (`users.must_change_password`): until
 * the user replaces it, their session reaches nothing but the password
 * change. A sign-in that proves who they are without that password (e-mail
 * code or link, Google, passkey) retires it instead: the user is in, and the
 * temporary password can no longer be used by anyone.
 */

// better-auth stores an e-mail + password pair as an account of this provider.
const CREDENTIAL_PROVIDER_ID = "credential";

/** What a `hooks.before` or `hooks.after` handler receives. */
type AuthHookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** The Better Auth field: returned with the session, never set by a client. */
export const mustChangePasswordField = {
  mustChangePassword: { type: "boolean", defaultValue: false, input: false },
} as const;

/**
 * What a session waiting on its password change may still call: reading
 * itself, signing out, the change itself, and the sign-in and recovery routes,
 * which act on no session whatever cookie comes with them. Exact paths only:
 * `/email-otp/change-email` acts on the session, `/email-otp/reset-password`
 * does not. A route left out is closed to such a session, the safe side: when
 * upgrading Better Auth, check its new sign-in routes against this list.
 */
const OPEN_PATHS: ReadonlySet<string> = new Set([
  "/get-session",
  "/sign-out",
  "/change-password",
  "/sign-in/email",
  "/sign-in/social",
  "/sign-in/email-otp",
  "/sign-in/magic-link",
  "/sign-up/email",
  "/callback/:id",
  "/magic-link/verify",
  "/passkey/generate-authenticate-options",
  "/passkey/verify-authentication",
  "/email-otp/send-verification-otp",
  "/email-otp/check-verification-otp",
  "/forget-password/email-otp",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/request-password-reset",
  "/reset-password",
  "/reset-password/:token",
  "/ok",
  "/error",
]);

/**
 * The routes that open a session without the password: the e-mail code, the
 * e-mail link, Google (its callback, or its ID token) and a passkey. Never
 * `/sign-in/email`, which is the temporary password itself.
 */
const PASSWORDLESS_SIGN_IN_PATHS: ReadonlySet<string> = new Set([
  "/sign-in/email-otp",
  "/magic-link/verify",
  "/callback/:id",
  "/sign-in/social",
  "/passkey/verify-authentication",
]);

export const isOpenWhilePasswordChangeRequired = (path: string): boolean => OPEN_PATHS.has(path);

export const isPasswordlessSignIn = (path: string): boolean => PASSWORDLESS_SIGN_IN_PATHS.has(path);

export const passwordChangeRequiredError = () =>
  new APIError("FORBIDDEN", {
    code: "PASSWORD_CHANGE_REQUIRED",
    message: "Change the temporary password before going on",
  });

/**
 * Whether the session a cookie names still stands, and whether its user must
 * still change a temporary password: one indexed read of the session's row
 * and its user's, never the cookie cache. Null for a session revoked or
 * expired since the cookie cache vouched for it, whatever the cache says:
 * a password change, a reset, a passwordless sign-in that retired a
 * temporary password, a sign-out elsewhere. `auth()` and the auth routes
 * ask it on every request a session makes.
 */
export async function readSessionAccess(session: {
  id: string;
  userId: string;
}): Promise<{ passwordChangeRequired: boolean } | null> {
  const [row] = await db
    .select({ mustChangePassword: users.mustChangePassword })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.id, session.id),
        eq(sessions.userId, session.userId),
        gt(sessions.expiresAt, sql`NOW()`),
      ),
    )
    .limit(1);
  return row ? { passwordChangeRequired: row.mustChangePassword } : null;
}

/** The user picked their own password. True when the requirement was there. */
async function clearPasswordChangeRequirement(userId: string): Promise<boolean> {
  const [cleared] = await db
    .update(users)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(and(eq(users.id, userId), eq(users.mustChangePassword, true)));
  return cleared.affectedRows > 0;
}

/**
 * After a reset wrote the new password: the requirement cleared and every
 * session of the user deleted, together, under the user's row lock that a
 * password sign-in confirms under (`confirmPasswordSignIn`). Better Auth
 * revokes the sessions before it writes the new password, and a sign-in
 * checked against the old one may open a session in between. Deleting them
 * again once the new password is written leaves it none, whichever takes the
 * lock first: before, its session is deleted here; after, it finds the new
 * password and refuses.
 */
export async function closePasswordReset(userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    await tx
      .update(users)
      .set({ mustChangePassword: false, updatedAt: new Date() })
      .where(and(eq(users.id, userId), eq(users.mustChangePassword, true)));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  });
}

/**
 * A sign-in without the temporary password (`sessionId`, the session it just
 * opened): the password is deleted, the requirement cleared and every other
 * session of the user revoked, together or not at all. Those sessions came
 * from the temporary password, and would otherwise reach everything once the
 * requirement is gone, as a password change revokes them. True when there was
 * a temporary password to retire. The user can set a password of their own
 * later.
 */
async function retireTemporaryPassword(userId: string, sessionId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The lock a password sign-in waits on (`confirmPasswordSignIn`).
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [cleared] = await tx
      .update(users)
      .set({ mustChangePassword: false, updatedAt: new Date() })
      .where(and(eq(users.id, userId), eq(users.mustChangePassword, true)));
    if (cleared.affectedRows === 0) return false;
    await tx
      .delete(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, CREDENTIAL_PROVIDER_ID)));
    await tx.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, sessionId)));
    return true;
  });
}

const passwordSignInBody = z.object({ password: z.string() });

/**
 * After `/sign-in/email` opened `session`: it stands only if the password it
 * was opened with still opens the account. That password was checked before
 * the session existed; meanwhile a passwordless sign-in may have retired it,
 * or a reset replaced it, and each revokes only the sessions it finds. Checked
 * again under the user's row lock, which the retirement holds, with a locking
 * read of the password, which waits for a reset in progress: otherwise the
 * session is deleted and the sign-in refused as a wrong password.
 */
export async function confirmPasswordSignIn(
  session: { id: string; userId: string },
  context: GenericEndpointContext | null | undefined,
): Promise<void> {
  if (context?.path !== "/sign-in/email") return;
  const body = passwordSignInBody.safeParse(context.body);
  const standing = await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, session.userId)).for("update");
    const [credential] = await tx
      .select({ password: accounts.password })
      .from(accounts)
      .where(
        and(eq(accounts.userId, session.userId), eq(accounts.providerId, CREDENTIAL_PROVIDER_ID)),
      )
      .limit(1)
      .for("update");
    const opens =
      body.success && credential?.password
        ? await context.context.password.verify({
            hash: credential.password,
            password: body.data.password,
          })
        : false;
    if (!opens) await tx.delete(sessions).where(eq(sessions.id, session.id));
    return opens;
  });
  if (!standing) {
    throw new APIError("UNAUTHORIZED", {
      code: "INVALID_EMAIL_OR_PASSWORD",
      message: "Invalid email or password",
    });
  }
}

const changePasswordBody = z.object({ currentPassword: z.string(), newPassword: z.string() });

/**
 * Before every auth route. A session waiting on its password change is
 * refused anywhere but the open paths, one the change revoked everywhere but
 * there, and the temporary password cannot be "changed" into itself.
 */
export async function temporaryPasswordBefore(ctx: AuthHookContext): Promise<void> {
  if (ctx.path === "/change-password") {
    const body = changePasswordBody.safeParse(ctx.body);
    if (!body.success || body.data.newPassword !== body.data.currentPassword) return;
    const session = await getSessionFromCtx(ctx);
    const access = session && (await readSessionAccess(session.session));
    if (access?.passwordChangeRequired) {
      throw new APIError("BAD_REQUEST", {
        code: "PASSWORD_MUST_BE_DIFFERENT",
        message: "Choose a password other than the temporary one",
      });
    }
    return;
  }
  if (isOpenWhilePasswordChangeRequired(ctx.path)) return;

  const session = await getSessionFromCtx(ctx);
  if (!session) return;
  const access = await readSessionAccess(session.session);
  // Revoked: refused here, or the route would read it from the cookie cache again.
  if (!access) {
    throw new APIError("UNAUTHORIZED", { code: "UNAUTHORIZED", message: "Unauthorized" });
  }
  if (access.passwordChangeRequired) throw passwordChangeRequiredError();
}

/**
 * The session cookie the route just set carries the user as it was read
 * before the requirement was cleared: written again, so the cookie cache
 * never serves the cleared requirement for its remaining minutes.
 */
async function rewriteSessionCookie(ctx: AuthHookContext): Promise<void> {
  const created = ctx.context.newSession;
  if (!created) return;
  const user = { ...created.user, mustChangePassword: false };
  await setSessionCookie(ctx, { session: created.session, user });
}

/**
 * After every auth route. A successful password change clears the
 * requirement; a passwordless sign-in retires the temporary password.
 */
export async function temporaryPasswordAfter(ctx: AuthHookContext): Promise<void> {
  if (ctx.path === "/change-password") {
    if (ctx.context.returned instanceof APIError) return;
    const user = ctx.context.session?.user ?? ctx.context.newSession?.user;
    if (user && (await clearPasswordChangeRequirement(user.id))) {
      await rewriteSessionCookie(ctx);
    }
    return;
  }
  if (!isPasswordlessSignIn(ctx.path)) return;
  // A sign-in that failed, or that only answered a redirect, opened no session.
  const created = ctx.context.newSession;
  if (created && (await retireTemporaryPassword(created.user.id, created.session.id))) {
    await rewriteSessionCookie(ctx);
  }
}
