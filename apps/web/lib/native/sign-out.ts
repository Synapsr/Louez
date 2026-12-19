import { orpcClient } from "@/lib/orpc/client";

import { hasNativeBridge } from "./bridge";
import { pushStatus } from "./capabilities";
import { forgetNativePushRecords } from "./push-registration";

/** A sign-out never waits longer than this on the phone's token. */
const FORGET_DEVICE_TIMEOUT_MS = 4_000;

/**
 * Inside the Louez app, right before a sign-out: this phone stops receiving
 * the account's notifications. Called by every sign-out path; does nothing in
 * a browser, never throws, and holds the sign-out a few seconds at most.
 */
export async function forgetNativePushDevice(): Promise<void> {
  if (!hasNativeBridge()) return;
  forgetNativePushRecords(window.localStorage);
  const unregister = (async () => {
    const status = await pushStatus();
    if (!status) return;
    await orpcClient.dashboard.notifications.unregisterNativePush({
      installationId: status.installationId,
    });
  })().catch(() => {
    // Already gone, offline or signed out: the server drops dead tokens itself.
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
