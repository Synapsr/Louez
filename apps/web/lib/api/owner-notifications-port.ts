import type { OwnerNotificationsPort } from "@louez/api/platform/ports/owner-notifications";

import { sendTestDiscordNotification, validateDiscordWebhook } from "@/lib/discord/client";
import { validateAndNormalizePhone } from "@/lib/sms/phone";

/** The store's own Discord channel and phone (packages/api services/owner-notifications.ts). */
export const ownerNotificationsPort: OwnerNotificationsPort = {
  discordWebhookAnswers: validateDiscordWebhook,
  sendDiscordTest: async (webhookUrl, storeName) =>
    (await sendTestDiscordNotification(webhookUrl, storeName)).success,
  normalizePhone: (phone) => validateAndNormalizePhone(phone).normalized,
};
