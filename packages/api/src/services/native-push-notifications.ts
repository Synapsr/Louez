import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";

import { retryTransactionOnDeadlock, type Database } from "@louez/db";
import { nativePushTokens as tokens, users } from "@louez/db/schema";
import type { RegisterNativePushInput } from "@louez/validations";

const MAX_REGISTRATIONS = 20;

/** Upserts the push token of one phone for the current user and store. */
export async function registerNativePushToken(params: {
  db: Database;
  userId: string;
  storeId: string;
  input: RegisterNativePushInput;
}): Promise<{ success: true }> {
  const { db, userId, storeId, input } = params;
  const { token, installationId } = input;

  await retryTransactionOnDeadlock(() =>
    db.transaction(async (tx) => {
      // Concurrent registrations in different stores share the same limit.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");

      // A shared phone that changed accounts must stop receiving the previous
      // account's events. An installation id alone never revokes another user's rows.
      await tx
        .delete(tokens)
        .where(
          and(
            eq(tokens.token, token),
            or(ne(tokens.userId, userId), ne(tokens.installationId, installationId)),
          ),
        );

      // Rotate the token in every store this installation already opted into.
      // Fresh ids keep outstanding tickets for the old token from affecting its replacement.
      const stale = and(
        eq(tokens.userId, userId),
        eq(tokens.installationId, installationId),
        ne(tokens.token, token),
      );
      const previous = await tx
        .select({ storeId: tokens.storeId })
        .from(tokens)
        .where(stale)
        .for("update");
      if (previous.length) await tx.delete(tokens).where(stale);

      const stores = new Set([storeId, ...previous.map((row) => row.storeId)]);
      const device = {
        userId,
        installationId,
        platform: input.platform,
        deviceName: input.deviceName ?? null,
        appVersion: input.appVersion,
        locale: input.locale ?? null,
      };
      await tx
        .insert(tokens)
        .values(
          [...stores].map((id) => ({ ...device, storeId: id, token, createdAt: sql`now(3)` })),
        )
        .onDuplicateKeyUpdate({ set: { ...device, failureCount: 0, updatedAt: new Date() } });

      const others = await tx
        .select({ id: tokens.id })
        .from(tokens)
        .where(
          and(eq(tokens.userId, userId), or(ne(tokens.token, token), ne(tokens.storeId, storeId))),
        )
        .orderBy(desc(tokens.createdAt), desc(tokens.id));
      const expired = others.slice(MAX_REGISTRATIONS - 1).map((row) => row.id);
      if (expired.length) {
        await tx.delete(tokens).where(and(eq(tokens.userId, userId), inArray(tokens.id, expired)));
      }
    }),
  );

  return { success: true };
}

/** Removes every token of one phone for the current user. */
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
