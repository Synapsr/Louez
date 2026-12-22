import { db, stores } from "@louez/db";
import { discordWebhookSchema } from "@louez/validations";
import { eq } from "drizzle-orm";

import { ownerNotificationsErrors } from "../contracts/owner-notifications";
import type { OwnerNotificationsPort } from "../platform/ports/owner-notifications";

/** Where the store itself is notified: its Discord channel and its owner's phone. */

const saveWebhook = (storeId: string, discordWebhookUrl: string | null) =>
  db
    .update(stores)
    .set({ discordWebhookUrl, updatedAt: new Date() })
    .where(eq(stores.id, storeId));

const savePhone = (storeId: string, ownerPhone: string | null) =>
  db.update(stores).set({ ownerPhone, updatedAt: new Date() }).where(eq(stores.id, storeId));

/** Saves the store's Discord webhook once Discord answers to it; null or blank disconnects it. */
export async function updateDiscordWebhook(
  storeId: string,
  webhookUrl: string | null,
  port: OwnerNotificationsPort,
) {
  if (!webhookUrl || webhookUrl.trim() === "") {
    await saveWebhook(storeId, null);
    return;
  }
  if (!discordWebhookSchema.safeParse({ webhookUrl }).success) {
    throw ownerNotificationsErrors.webhookMalformed();
  }
  if (!(await port.discordWebhookAnswers(webhookUrl))) {
    throw ownerNotificationsErrors.webhookUnreachable();
  }
  await saveWebhook(storeId, webhookUrl);
}

/** Posts a test message to the store's Discord channel. */
export async function testDiscordWebhook(
  store: { name: string; discordWebhookUrl: string | null },
  port: OwnerNotificationsPort,
) {
  if (!store.discordWebhookUrl) throw ownerNotificationsErrors.noWebhook();
  if (!(await port.sendDiscordTest(store.discordWebhookUrl, store.name))) {
    throw ownerNotificationsErrors.testFailed();
  }
}

/** Saves the owner's phone in E.164 and returns it; null or blank removes it. */
export async function updateOwnerPhone(
  storeId: string,
  phone: string | null,
  port: OwnerNotificationsPort,
): Promise<string | null> {
  if (!phone || phone.trim() === "") {
    await savePhone(storeId, null);
    return null;
  }
  const ownerPhone = port.normalizePhone(phone);
  if (!ownerPhone) throw ownerNotificationsErrors.phoneInvalid();
  await savePhone(storeId, ownerPhone);
  return ownerPhone;
}
