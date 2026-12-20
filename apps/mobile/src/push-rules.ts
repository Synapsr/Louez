/**
 * What push.ts decides on its own, without the notification modules. Pure
 * (no React Native import) for `node --test`.
 */
import type { PushPermissionStatus } from "./bridge/protocol";

/**
 * The system's answer as the pages see it. `grantedBefore`: this installation
 * has had the permission, so a "denied" now means the user turned it off.
 */
export function readPermission(
  permission: { status: string; canAskAgain: boolean },
  grantedBefore = false,
): PushPermissionStatus {
  if (permission.status === "granted") return "granted";
  if (permission.status !== "denied") return "undetermined";
  // Android 13+ reports "denied" before the first prompt: still askable. Once
  // the permission was granted, a "denied" means it was turned off in the
  // phone's settings, even when Android could still ask again.
  return permission.canAskAgain && !grantedBefore ? "undetermined" : "denied";
}

/**
 * The taps on notifications that open a page: the notification itself (not
 * one of its buttons), once each, though the system reports the tap that
 * launched the app twice (its listener and the last response).
 */
export class NotificationTaps {
  private last: string | null = null;

  constructor(private readonly defaultAction: string) {}

  take(tap: { actionIdentifier: string; notificationId: string }): boolean {
    if (tap.actionIdentifier !== this.defaultAction || tap.notificationId === this.last) {
      return false;
    }
    this.last = tap.notificationId;
    return true;
  }
}
