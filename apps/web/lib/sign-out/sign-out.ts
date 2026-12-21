import { authClient } from "@louez/auth/client";

import {
  type NativePushRelease,
  releaseNativePushDevice,
  settleNativePushAfterSignOut,
} from "@/lib/native/sign-out";

import { clearAccountBrowserState } from "./browser-state";

export interface AccountSessionEndDeps {
  releaseNativePush: () => Promise<NativePushRelease | null>;
  settleNativePush: (release: NativePushRelease | null, signedOut: boolean) => void;
  clearBrowserState: () => void;
}

/**
 * Ends the session with `end`, and `ended` reads from its result whether it
 * did. Every sign-out of the dashboard goes through it, for what it owes the
 * device: inside the Louez app the phone first stops receiving the account's
 * notifications; once the session has ended, the browser forgets the account
 * (lib/sign-out/browser-state.ts). A sign-out that fails, or throws, changes
 * nothing the user chose on this device.
 */
export const endAccountSessionWith =
  (deps: AccountSessionEndDeps) =>
  async <T>(end: () => Promise<T>, ended: (result: T) => boolean): Promise<T> => {
    const release = await deps.releaseNativePush();
    let signedOut = false;
    try {
      const result = await end();
      signedOut = ended(result);
      return result;
    } finally {
      deps.settleNativePush(release, signedOut);
      if (signedOut) deps.clearBrowserState();
    }
  };

export const endAccountSession = endAccountSessionWith({
  releaseNativePush: releaseNativePushDevice,
  settleNativePush: settleNativePushAfterSignOut,
  clearBrowserState: clearAccountBrowserState,
});

/** Ends this browser's session: `{ error }` when it did not. */
export const signOutOfAccount = () =>
  endAccountSession(
    () => authClient.signOut(),
    (result) => !result.error,
  );

/**
 * Ends the session, then a full load of `destination` (the login page by
 * default): nothing of the store stays in memory.
 */
export const signOutToLogin = async (destination = "/login") => {
  const result = await signOutOfAccount();
  if (!result.error) window.location.assign(destination);
  return result;
};
