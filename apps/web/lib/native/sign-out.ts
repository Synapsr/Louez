import { orpcClient } from "@/lib/orpc/client";

import { hasNativeBridge } from "./bridge";
import {
  pendingNativePushRevocation,
  registeredInstallationId,
  settleNativePushRecords,
} from "./push-registration";

/** A sign-out never waits longer than this on the server. */
const FORGET_DEVICE_TIMEOUT_MS = 2_000;

/** What a sign-out asked of the server for this phone, before it knows its own outcome. */
export interface NativePushRelease {
  storage: Storage;
  /** The server confirmed this phone no longer receives the account's notifications. */
  removedOnServer: boolean;
}

/**
 * Inside the Louez app, right before a sign-out: this phone stops receiving
 * the account's notifications. The server already removes the phone with the
 * session the sign-out ends; this removes it at once, with the installation
 * this page registered, without waiting on the phone. Nothing is forgotten
 * here: `settleNativePushAfterSignOut` does it once the sign-out's outcome is
 * known. Null in a browser; never throws, and holds the sign-out two seconds
 * at most.
 */
export async function releaseNativePushDevice(): Promise<NativePushRelease | null> {
  if (!hasNativeBridge()) return null;
  const storage = window.localStorage;
  const release: NativePushRelease = { storage, removedOnServer: false };
  const installationId = registeredInstallationId(storage) ?? pendingNativePushRevocation(storage);
  if (!installationId) return release;
  const unregister = orpcClient.dashboard.notifications
    .unregisterNativePush({ installationId })
    .then(
      () => {
        release.removedOnServer = true;
      },
      () => {
        // Offline or already signed out: the session's end removes it anyway.
      },
    );
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    unregister,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, FORGET_DEVICE_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  return release;
}

/**
 * After the sign-out: signed out, the next account starts fresh on this
 * phone; still signed in (the sign-out failed), the user's choices stay, a
 * notifications "turned off" first.
 */
export function settleNativePushAfterSignOut(
  release: NativePushRelease | null,
  signedOut: boolean,
): void {
  if (!release) return;
  settleNativePushRecords(release.storage, {
    signedOut,
    removedOnServer: release.removedOnServer,
  });
}
