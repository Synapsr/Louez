/**
 * What the store's own notification channels take from the app: Discord, and
 * the reading of a phone number (apps/web lib/discord, lib/sms).
 */
export interface OwnerNotificationsPort {
  /** Whether Discord answers to this webhook now. */
  discordWebhookAnswers: (webhookUrl: string) => Promise<boolean>;
  /** Posts the test message to the webhook; false when Discord did not take it. */
  sendDiscordTest: (webhookUrl: string, storeName: string) => Promise<boolean>;
  /** The number in E.164 (a national one reads as French), or null when it is not one. */
  normalizePhone: (phone: string) => string | null;
}
