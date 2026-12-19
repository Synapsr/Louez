import * as Notifications from "expo-notifications";

/** The number on the app icon (iOS; Android launchers show a dot from the notifications). */
export function setAppBadge(count: number): void {
  Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => {});
}
