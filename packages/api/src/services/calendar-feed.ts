import { db, storeIntegrations, stores } from "@louez/db";
import { hasPermission, type MemberRole } from "@louez/utils";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import { platformErrors } from "../platform/errors";

/** The store's calendar feed (ICS), and what the dialog that shares it shows. */

const GOOGLE_CALENDAR_PROVIDER_KEY = "google-calendar";

/** A new token for the store's feed: the links given out before stop working. */
export async function regenerateIcsToken(storeId: string): Promise<{ token: string }> {
  const token = nanoid(32);
  await db
    .update(stores)
    .set({ icsToken: token, updatedAt: new Date() })
    .where(eq(stores.id, storeId));
  return { token };
}

/**
 * The feed's token, made the first time it is asked for. A member who may not
 * manage the settings reads it, but does not make it.
 */
export async function getIcsToken(
  store: { id: string; icsToken: string | null },
  role: MemberRole,
): Promise<{ token: string }> {
  if (store.icsToken) return { token: store.icsToken };
  if (!hasPermission(role, "manage_settings")) {
    throw platformErrors.permissionDenied("manage_settings");
  }
  return regenerateIcsToken(store.id);
}

/** The feed's token, and whether Google Calendar is connected ("connect" or "manage"). */
export async function getCalendarSyncState(
  store: { id: string; icsToken: string | null },
  role: MemberRole,
): Promise<{ token: string; googleConnected: boolean }> {
  const [{ token }, google] = await Promise.all([
    getIcsToken(store, role),
    db.query.storeIntegrations.findFirst({
      columns: { id: true },
      where: and(
        eq(storeIntegrations.storeId, store.id),
        eq(storeIntegrations.providerKey, GOOGLE_CALENDAR_PROVIDER_KEY),
      ),
      with: { credentials: { columns: { refreshTokenEncrypted: true } } },
    }),
  ]);
  return { token, googleConnected: Boolean(google?.credentials?.refreshTokenEncrypted) };
}
