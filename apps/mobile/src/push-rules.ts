/**
 * What push.ts decides on its own, without the notification modules. Pure
 * (no React Native import) for `node --test`.
 */
import type { PushPermissionStatus } from "./bridge/protocol";

/** The system's answer as the pages see it. */
export function readPermission(permission: {
  status: string;
  canAskAgain: boolean;
}): PushPermissionStatus {
  if (permission.status === "granted") return "granted";
  // Android 13+ reports "denied" before the first prompt: still askable.
  if (permission.status === "denied" && !permission.canAskAgain) return "denied";
  return "undetermined";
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
