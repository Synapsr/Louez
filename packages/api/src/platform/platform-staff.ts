import { isPlatformAdmin } from "@louez/auth/platform-admin";
import { db, excludeDemoStores, stores, users } from "@louez/db";
import { and, eq } from "drizzle-orm";

// Platform staff (`isPlatformAdmin`): who open every store but a demo one, as
// `platform_admin` where they are no member (apps/web lib/store-context.ts
// `getUserStores`, platform/actor.ts).

/** Whether platform staff open `storeId`: a store that exists and is not a demo one. */
export async function staffMayOpen(storeId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.id, storeId), excludeDemoStores()))
    .limit(1);
  return Boolean(row);
}

/**
 * Whether the person whose account is `userId` is platform staff (`isPlatformAdmin`, by
 * the e-mail of their account): for what they carry out in their own session outside a
 * request, such as a step a link hands them.
 */
export async function isPlatformStaffAccount(userId: string): Promise<boolean> {
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return isPlatformAdmin(user?.email);
}
