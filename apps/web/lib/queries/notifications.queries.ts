import { orpc } from "@/lib/orpc/react";

/** The store's own Discord channel and phone. */
export const ownerNotificationsMutations = {
  updateDiscordWebhook: () => orpc.dashboard.notifications.updateDiscordWebhook.mutationOptions(),
  testDiscordWebhook: () => orpc.dashboard.notifications.testDiscordWebhook.mutationOptions(),
  updateOwnerPhone: () => orpc.dashboard.notifications.updateOwnerPhone.mutationOptions(),
};
