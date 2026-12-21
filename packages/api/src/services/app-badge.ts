import { and, count, eq, inArray } from "drizzle-orm";

import { db, reservations, storeMembers } from "@louez/db";

/**
 * Each user's pending reservation requests, over every store they belong to:
 * the Louez app's icon badge, counted as the dashboard counts the requests of
 * a store (`pollReservations`). One query for any number of users: a push to
 * a store's members (apps/web/lib/push/expo.ts) badges each of their phones.
 */
export async function pendingRequestCounts(userIds: string[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: storeMembers.userId, pending: count(reservations.id) })
    .from(storeMembers)
    .innerJoin(
      reservations,
      and(eq(reservations.storeId, storeMembers.storeId), eq(reservations.status, "pending")),
    )
    .where(inArray(storeMembers.userId, userIds))
    .groupBy(storeMembers.userId);
  return new Map(rows.map((row) => [row.userId, row.pending]));
}

/** One user's pending requests over all their stores (`account.getAppBadge`). */
export async function pendingRequestCount(userId: string): Promise<number> {
  return (await pendingRequestCounts([userId])).get(userId) ?? 0;
}
