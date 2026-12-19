import * as Notifications from "expo-notifications";

/** The number on the app icon (iOS; Android launchers show a dot from the notifications). */
export function setAppBadge(count: number): void {
  Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => {});
}

/** Signed out: no badge, and no notification of the account left in the list. */
export function clearAppNotifications(): void {
  setAppBadge(0);
  Notifications.dismissAllNotificationsAsync().catch(() => {});
}
