import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { retryTransactionOnDeadlock, type Database } from "@louez/db";
import { nativePushTokens as tokens, sessions, users } from "@louez/db/schema";
import type { RegisterNativePushInput } from "@louez/validations";

import { ApiServiceError } from "./errors";

/** Phones per account: registering one more forgets the oldest. */
export const MAX_NATIVE_PUSH_PHONES = 10;

/**
 * Registers this phone's push token for the current user, like a web push
 * subscription: one row per phone, whatever the store it was sent from, and
 * the phone gets the events of every store the user belongs to. The row lives
 * as long as `sessionId`: a sign-out or a revoked session deletes it.
 *
 * The phone is its installation id, and the token never decides alone whose
 * row it replaces. Another account's row gives up the token only on the same
 * installation (a shared phone, where one account is signed in at a time),
 * and only to a sign-in at least as recent as its own: a late request from
 * the account signed in before cannot take the phone back. A token another
 * account holds on another installation is refused. Within an account, a
 * request from an older session than the row's changes nothing.
 */
export async function registerNativePushToken(params: {
  db: Database;
  userId: string;
  sessionId: string;
  input: RegisterNativePushInput;
}): Promise<{ success: true }> {
  const { db, userId, sessionId, input } = params;
  const { token, installationId } = input;

  await retryTransactionOnDeadlock(() =>
    db.transaction(async (tx) => {
      // Concurrent registrations of one account share the same limit.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");

      // Each on its unique key, so only these rows are locked.
      const holderOf = (where: ReturnType<typeof and>) =>
        tx
          .select({
            id: tokens.id,
            userId: tokens.userId,
            installationId: tokens.installationId,
            token: tokens.token,
            sessionId: tokens.sessionId,
          })
          .from(tokens)
          .where(where)
          .for("update");
      const [mine] = await holderOf(
        and(eq(tokens.userId, userId), eq(tokens.installationId, installationId)),
      );
      const [holder] = await holderOf(eq(tokens.token, token));

      const signIns = await tx
        .select({ id: sessions.id, createdAt: sessions.createdAt })
        .from(sessions)
        .where(
          inArray(
            sessions.id,
            [sessionId, mine?.sessionId, holder?.sessionId].filter((id) => id !== undefined),
          ),
        );
      const signedInAt = new Map(signIns.map((row) => [row.id, row.createdAt.getTime()]));
      const current = signedInAt.get(sessionId);
      // The session ended meanwhile: nothing to bind the phone to.
      if (current === undefined) throw new ApiServiceError("UNAUTHORIZED", "errors.unauthorized");
      const notOlderThan = (row: { sessionId: string }) =>
        current >= (signedInAt.get(row.sessionId) ?? 0);

      if (holder && holder.id !== mine?.id && holder.userId !== userId) {
        // Another account's phone, or the account signed in on this one since.
        if (holder.installationId !== installationId || !notOlderThan(holder)) {
          throw new ApiServiceError("FORBIDDEN", "errors.unauthorized");
        }
      }
      // A late request from an earlier session of this account on this phone.
      if (mine && !notOlderThan(mine)) return;

      // The token moves here: from another account on this phone (it stops
      // receiving that account's events), or from this account's other row.
      if (holder && holder.id !== mine?.id) await tx.delete(tokens).where(eq(tokens.id, holder.id));
      // A new token of this phone replaces the old one under a fresh id, so
      // receipts of pushes to the old token never touch its replacement.
      if (mine && mine.token !== token) await tx.delete(tokens).where(eq(tokens.id, mine.id));

      const device = {
        sessionId,
        platform: input.platform,
        deviceName: input.deviceName ?? null,
        appVersion: input.appVersion,
        locale: input.locale ?? null,
      };
      await tx
        .insert(tokens)
        .values({
          ...device,
          userId,
          installationId,
          token,
          createdAt: sql`now(3)`,
          registeredAt: sql`now(3)`,
        })
        .onDuplicateKeyUpdate({
          set: { ...device, failureCount: 0, registeredAt: sql`now(3)` },
        });

      const others = await tx
        .select({ id: tokens.id })
        .from(tokens)
        .where(and(eq(tokens.userId, userId), ne(tokens.installationId, installationId)))
        .orderBy(desc(tokens.registeredAt), desc(tokens.id));
      const expired = others.slice(MAX_NATIVE_PUSH_PHONES - 1).map((row) => row.id);
      if (expired.length) {
        await tx.delete(tokens).where(and(eq(tokens.userId, userId), inArray(tokens.id, expired)));
      }
    }),
  );

  return { success: true };
}

/** Removes this phone's token for the current user. */
export async function unregisterNativePushToken(params: {
  db: Database;
  userId: string;
  installationId: string;
}): Promise<{ success: true }> {
  await params.db
    .delete(tokens)
    .where(and(eq(tokens.userId, params.userId), eq(tokens.installationId, params.installationId)));
  return { success: true };
}
