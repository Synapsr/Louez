import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";

import { retryTransactionOnDeadlock, type Database } from "@louez/db";
import { nativePushTokens as tokens, users } from "@louez/db/schema";
import type { RegisterNativePushInput } from "@louez/validations";

/** Phones per account: registering one more forgets the oldest. */
export const MAX_NATIVE_PUSH_PHONES = 10;

/**
 * Registers this phone's push token for the current user, like a web push
 * subscription: one row per phone, whatever the store it was sent from, and
 * the phone gets the events of every store the user belongs to. The row lives
 * as long as `sessionId`: a sign-out or a revoked session deletes it.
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

      // A token belongs to one phone and one account: registered by another
      // account (a shared phone), it stops receiving the previous one's events.
      // An installation id alone never revokes another user's row.
      await tx
        .delete(tokens)
        .where(
          and(
            eq(tokens.token, token),
            or(ne(tokens.userId, userId), ne(tokens.installationId, installationId)),
          ),
        );
      // A new token of this phone replaces the old one under a fresh id, so
      // receipts of pushes to the old token never touch its replacement.
      await tx
        .delete(tokens)
        .where(
          and(
            eq(tokens.userId, userId),
            eq(tokens.installationId, installationId),
            ne(tokens.token, token),
          ),
        );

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
