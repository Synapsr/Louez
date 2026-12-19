import { orpcClient } from "@/lib/orpc/client";

import { hasNativeBridge } from "./bridge";
import {
  forgetNativePushRecords,
  pendingNativePushRevocation,
  registeredInstallationId,
} from "./push-registration";

/** A sign-out never waits longer than this on the server. */
const FORGET_DEVICE_TIMEOUT_MS = 2_000;

/**
 * Inside the Louez app, right before a sign-out: this phone stops receiving
 * the account's notifications. The server already removes the phone with the
 * session the sign-out ends; this removes it at once, with the installation
 * this page registered, without waiting on the phone. Called by every
 * sign-out path; does nothing in a browser, never throws, and holds the
 * sign-out two seconds at most.
 */
export async function forgetNativePushDevice(): Promise<void> {
  if (!hasNativeBridge()) return;
  const storage = window.localStorage;
  const installationId = registeredInstallationId(storage) ?? pendingNativePushRevocation(storage);
  forgetNativePushRecords(storage);
  if (!installationId) return;
  const unregister = orpcClient.dashboard.notifications
    .unregisterNativePush({ installationId })
    .catch(() => {
      // Offline or already signed out: the session's end removes it anyway.
    });
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    unregister,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, FORGET_DEVICE_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
}
